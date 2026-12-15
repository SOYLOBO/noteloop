"""Measure the picking hand in a user-selected region. No network calls."""
import argparse
import json
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

TIPS = [4, 8, 12, 16]


def movement(prev, frame, points):
    """Track patches near each tip, compensating for motion at the knuckles."""
    scale = np.linalg.norm(points[5] - points[17])
    if scale < 10:
        return None
    grid = np.indices((5, 5)).reshape(2, -1).T - 2
    roots = [5, 9, 13, 17]
    patches = points[TIPS + roots, None] + grid[None] * max(2, scale / 30)
    start = patches.reshape(-1, 2).astype(np.float32)
    finish, status, error = cv2.calcOpticalFlowPyrLK(
        prev, frame, start, None, winSize=(17, 17), maxLevel=2
    )
    if finish is None:
        return None
    ok = ((status != 0) & (error < 45)).reshape(8, -1)
    if np.any(ok.sum(axis=1) < 6):
        return None
    delta = (finish - start).reshape(8, -1, 2)
    flow = np.array([np.median(a[b], axis=0) for a, b in zip(delta, ok)])
    relative = flow[:4] - np.median(flow[4:], axis=0)
    # Thumb moves across the palm. The other fingers usually curl toward it.
    direction = points[roots] - points[TIPS]
    direction[0] = points[17] - points[5]
    direction /= np.maximum(1, np.linalg.norm(direction, axis=1, keepdims=True))
    strength = (relative * direction).sum(axis=1) / scale
    return np.round(strength, 5).tolist()


def track(cap, model, box):
    x, y, w, h = box
    vision = mp.tasks.vision
    opts = vision.HandLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),
        running_mode=vision.RunningMode.VIDEO, num_hands=1,
        min_hand_detection_confidence=0.4, min_hand_presence_confidence=0.4,
        min_tracking_confidence=0.4,
    )
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    prev = prior = None
    last = -1
    frames = []
    with vision.HandLandmarker.create_from_options(opts) as hand:
        while True:
            ok, image = cap.read()
            if not ok:
                break
            # Use presentation timestamps with a constant-rate fallback.
            timestamp = round(cap.get(cv2.CAP_PROP_POS_MSEC))
            if timestamp <= last:
                timestamp = max(last + 1, round(len(frames) * 1000 / fps))
            last = timestamp
            region = image[y:y+h, x:x+w]
            rgb = cv2.cvtColor(region, cv2.COLOR_BGR2RGB)
            result = hand.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), timestamp)
            entry = {'t': timestamp / 1000}
            if result.hand_landmarks:
                points = np.array([[p.x * w, p.y * h] for p in result.hand_landmarks[0]])
                gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY)
                if prior is not None:
                    entry['motion'] = movement(prev, gray, prior)
                entry['points'] = points
                prev, prior = gray, points
            else:
                prev = prior = None
            frames.append(entry)

    # Smooth short tremors and keep missing detections empty.
    raw = [f.get('points') for f in frames]
    for i, frame in enumerate(frames):
        if raw[i] is None:
            continue
        total, weight = raw[i].copy(), 1.
        for j in [i - 1, i + 1]:
            if not 0 <= j < len(raw) or raw[j] is None:
                continue
            if abs(frames[j]['t'] - frame['t']) > .08:
                continue
            total += .45 * raw[j]
            weight += .45
        frame['points'] = (total / weight + [x, y]).round(2).tolist()
    return frames


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video', type=Path)
    parser.add_argument('model', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--roi', nargs=4, type=int, metavar=('X', 'Y', 'WIDTH', 'HEIGHT'))
    args = parser.parse_args()
    if not args.model.is_file():
        parser.error('Supply a local MediaPipe hand_landmarker.task file.')
    if args.output.exists():
        parser.error('Choose a new tracking file.')
    cv2.setNumThreads(1)
    cap = cv2.VideoCapture(str(args.video))
    try:
        if not cap.isOpened():
            parser.error('Cannot decode video.')
        width, height = int(cap.get(3)), int(cap.get(4))
        roi = args.roi or [0, 0, width, height]
        x, y, w, h = roi
        if min(x, y) < 0 or min(w, h) < 32 or x+w > width or y+h > height:
            parser.error('Choose a picking region inside the decoded picture.')
        frames = track(cap, args.model, roi)
    finally:
        cap.release()
    count = sum('points' in row for row in frames)
    if not count:
        parser.error('No hand found. Check the region and camera angle.')
    with args.output.open('x') as target:
        json.dump(dict(width=width, height=height, roi=roi, frames=frames), target, allow_nan=False)
    print(f'Tracked {count} of {len(frames)} frames.')


if __name__ == '__main__':
    main()
