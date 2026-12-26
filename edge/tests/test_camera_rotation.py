"""Synthetic frames only. No camera, network or enrollment data."""
import os
from pathlib import Path
import runpy
import unittest
from unittest.mock import MagicMock, patch

import cv2
import numpy as np

from camera import Camera


class CameraRotation(unittest.TestCase):
    def setUp(self):
        self.frame = np.arange(4 * 8 * 3, dtype=np.uint8).reshape(4, 8, 3)

    def test_v4l2_rotates_both_axes_once(self):
        camera = Camera('', rotation=180)
        camera._cap = MagicMock()
        camera._cap.read.return_value = True, self.frame
        ok, frame = camera.read()
        self.assertTrue(ok)
        np.testing.assert_array_equal(frame, self.frame[::-1, ::-1])

    def test_rpicam_rotates_after_jpeg_decode(self):
        camera = Camera('', backend='rpicam', rotation=180)
        camera._process = MagicMock()
        camera._process.poll.return_value = None
        ok, jpeg = cv2.imencode('.jpg', self.frame)
        self.assertTrue(ok)
        camera._jpeg = jpeg.tobytes()
        camera._sequence = 1
        decoded = cv2.imdecode(jpeg, cv2.IMREAD_COLOR)
        ok, frame = camera.read()
        self.assertTrue(ok)
        np.testing.assert_array_equal(frame, decoded[::-1, ::-1])

    def test_default_preserves_frame(self):
        camera = Camera('')
        camera._cap = MagicMock()
        camera._cap.read.return_value = True, self.frame
        self.assertIs(camera.read()[1], self.frame)

    def test_failed_capture_returns_no_frame(self):
        camera = Camera('', rotation=180)
        camera._cap = MagicMock()
        camera._cap.read.return_value = False, None
        with self.assertLogs('camera', level='WARNING'):
            self.assertEqual(camera.read(), (False, None))

    def test_rotation_config(self):
        path = Path(__file__).resolve().parents[1] / 'config.py'
        with patch.dict(os.environ, {'EDGE_ENV_FILE': ''}):
            os.environ.pop('CAMERA_ROTATION', None)
            self.assertEqual(runpy.run_path(str(path)).get('CAMERA_ROTATION'), 0)
            os.environ['CAMERA_ROTATION'] = '180'
            self.assertEqual(runpy.run_path(str(path))['CAMERA_ROTATION'], 180)
            for invalid in ('90', 'invalid'):
                os.environ['CAMERA_ROTATION'] = invalid
                with self.assertRaisesRegex(ValueError, 'CAMERA_ROTATION'):
                    runpy.run_path(str(path))

    def test_kiosk_feed_preserves_rotated_image_and_upright_overlay(self):
        import main
        from health import AppState
        from stream_server import create_app

        source = np.zeros((160, 320, 3), dtype=np.uint8)
        source[:40, :40] = 255
        camera = Camera('', rotation=180)
        camera._cap = MagicMock()
        camera._cap.read.return_value = True, source
        ok, frame = camera.read()
        self.assertTrue(ok)
        state = AppState(test_mode=True)
        state.camera_opened = True
        main.draw_and_publish(state, frame, [], 95)
        with create_app(state).test_client() as client:
            self.assertIn(b'/video_feed', client.get('/kiosk').data)
            with client.get('/video_feed', buffered=False) as response:
                chunk = next(iter(response.response))
        jpeg = chunk.split(b'\r\n\r\n', 1)[1]
        preview = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR)
        self.assertGreater(preview[-20, -20].mean(), 240)  # marker moved
        self.assertLess(preview[32, 20].mean(), 10)
        self.assertGreater(preview[:24, :120].max(), 180)  # overlay stays on top

    def test_kiosk_native_capture_size(self):
        root = Path(__file__).resolve().parents[1]
        with patch.dict(os.environ, {'EDGE_ENV_FILE': str(root / '.env.example')}):
            for key in ('CAMERA_WIDTH', 'CAMERA_HEIGHT'):
                os.environ.pop(key, None)
            cfg = runpy.run_path(str(root / 'config.py'))
        self.assertEqual((cfg['CAMERA_WIDTH'], cfg['CAMERA_HEIGHT']), (1024, 600))

    def test_kiosk_native_overlay_fits_near_right_edge(self):
        import main
        from health import AppState

        frame = np.zeros((600, 1024, 3), dtype=np.uint8)
        face = dict(box=(998, 260, 50, 60), label='Test', similarity=95, status='matched')
        main.draw_and_publish(AppState(test_mode=True), frame, [face], 95)
        # Leave room for the HTML clock at the top left.
        self.assertFalse(frame[:40, :240].any())
        self.assertTrue(frame[:40, 350:674].any())
        self.assertTrue(frame[226:256, 800:970].any())
        self.assertFalse(frame[226:256, -2:].any())
        self.assertTrue(frame[280, 1021:1024].any())
