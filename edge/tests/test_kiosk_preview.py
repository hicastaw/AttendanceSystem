"""Browser regression với video giả; không camera, HTTP server hoặc dữ liệu thật."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from stream_server import _INDEX_HTML, _KIOSK_HTML, _PREVIEW_JS


class KioskPreview(unittest.TestCase):
    @unittest.skipUnless(shutil.which('chromium'), 'Cần Chromium có sẵn để chạy JavaScript')
    def test_stale_video_disconnect_retry_and_health_timeout(self):
        checks = r"""
(async()=>{
 const passed=[];
 function check(ok,name){if(!ok)throw Error(name);passed.push(name);}
 for(const page of PAGES){
  const script=page.split('<script>')[1].split('</script>')[0];
  check(typeof new Function(script)==='function','page JavaScript compiles');
 }
 const kiosk=PAGES[1].split('<script>')[0];
 const parsed=new DOMParser().parseFromString(kiosk,'text/html');
 document.head.append(parsed.querySelector('style'));
 document.body.append(...parsed.body.children);
 const img=document.getElementById('video');
 check(img.clientWidth===innerWidth && img.clientHeight===innerHeight &&
       getComputedStyle(img).objectFit==='contain','full viewport without cropping');
 check(['video','top','banner','camwarn'].every(id=>{
   const cursor=getComputedStyle(document.getElementById(id)).cursor;
   return cursor.includes('data:image/') && cursor.endsWith('none');
 }),'transparent kiosk cursor with hidden fallback');
 let now=10000;Date.now=()=>now;
 const handlers={};
 const video={style:{},src:'',addEventListener:(event,fn)=>handlers[event]=fn,
  removeAttribute:()=>video.src=''};
 const warning={hidden:false,textContent:''};
 const preview=monitorPreview(video,warning);
 const healthy={camera_status:'streaming',frame_age_seconds:.1};
 preview.update({camera_status:'no_recent_frame',frame_age_seconds:10});
 check(video.style.visibility==='hidden'&&!warning.hidden&&!video.src,'stale frame hidden with warning');
 preview.update(healthy);
 check(video.src.startsWith('/video_feed?')&&video.style.visibility==='hidden','wait for decoded image before display');
 handlers.load();
 check(video.style.visibility==='visible'&&warning.hidden&&preview.update(healthy),'decoded stream visible');
 preview.update({camera_status:'streaming',frame_age_seconds:4});
 check(video.style.visibility==='hidden'&&!warning.hidden&&!video.src,'stale age overrides streaming flag');
 preview.update(healthy);
 check(!video.src,'retry rate limited');
 now+=2100;preview.update(healthy);handlers.load();
 check(preview.update(healthy)&&video.src.endsWith(String(now)),'stream resumes after recovery');
 handlers.error();
 check(video.style.visibility==='hidden'&&!warning.hidden&&!video.src,'MJPEG error hides old image');
 now+=2100;preview.update(healthy);now+=3100;preview.update(healthy);
 check(!video.src&&!warning.hidden,'loading timeout closes stalled request');
 now+=2100;preview.update(healthy);handlers.load();
 preview.unavailable('Mất kết nối Edge');handlers.load();
 check(video.style.visibility==='hidden'&&!warning.hidden,'late load cannot reveal video after disconnect');
 globalThis.fetch=async()=>({ok:false,status:503});
 let rejected=false;try{await readHealth();}catch(e){rejected=e.message==='HTTP 503';}
 check(rejected,'unhealthy HTTP response rejected');
 const realSetTimeout=globalThis.setTimeout,realClearTimeout=globalThis.clearTimeout;
 let abortTimer,cleared=false;
 globalThis.setTimeout=(fn,ms)=>{check(ms===2000,'health timeout bounded to 2 seconds');abortTimer=fn;return 1;};
 globalThis.clearTimeout=()=>cleared=true;
 globalThis.fetch=(_,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('aborted'))));
 const pending=readHealth();abortTimer();
 rejected=false;try{await pending;}catch(e){rejected=e.message==='aborted';}
 globalThis.setTimeout=realSetTimeout;globalThis.clearTimeout=realClearTimeout;
 check(rejected&&cleared,'hanging health request aborted and timer cleared');
 document.body.textContent='RESULT:'+JSON.stringify(passed);
})().catch(e=>document.body.textContent='FAILED:'+e.message);
"""
        with tempfile.TemporaryDirectory(prefix='kiosk-regression-') as temporary:
            page = Path(temporary) / 'test.html'
            checks = checks.replace('PAGES', json.dumps([_INDEX_HTML, _KIOSK_HTML], ensure_ascii=False)).replace('</script>', '<\\/script>')
            page.write_text('<!doctype html><body><script>' + _PREVIEW_JS + checks + '</script>', encoding='utf-8')
            result = subprocess.run([
                # --no-sandbox: runner Ubuntu 24.04 (CI) chặn user namespace nên sandbox
                # của Chromium dừng ở ZygoteHostImpl::Init; trang test là file cục bộ.
                shutil.which('chromium'), '--headless', '--disable-gpu', '--no-sandbox',
                '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
                '--user-data-dir=' + str(Path(temporary) / 'profile'),
                '--dump-dom', page.as_uri(),
            ], capture_output=True, text=True, timeout=25)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertIn('<body>RESULT:', result.stdout, result.stdout[-600:])
        names = json.loads(result.stdout.split('<body>RESULT:', 1)[1].split('</body>', 1)[0])
        self.assertEqual(len(names), 16)


if __name__ == '__main__':
    unittest.main()
