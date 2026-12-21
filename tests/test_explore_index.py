#!/usr/bin/env python3
"""Explore-index generator tests: no network, fake Search API responses.

Covers: category coverage, trimming/merging, quota waiting, validation,
and the guarantee that a failed/incomplete generation never replaces the
last good index.
"""
import io
import json
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
import build_explore_index as bx


def raw_item(i, topic):
    return dict(full_name=f'owner{i}/app{i}', description='desc ' + topic,
                stargazers_count=1000 - i, forks_count=i,
                license=dict(spdx_id='MIT'), language='Python',
                topics=[topic, 'linux'], archived=False, fork=False,
                owner=dict(avatar_url='https://avatars.githubusercontent.com/u/1?v=4'),
                default_branch='main', created_at='2024-01-01T00:00:00Z',
                pushed_at='2026-12-01T00:00:00Z')


class FakeResponse(io.BytesIO):
    def __init__(self, payload, headers=None):
        super().__init__(json.dumps(payload).encode())
        self.headers = headers or {'X-RateLimit-Remaining': '29'}

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


def fake_opener(fail_on=None):
    calls = []

    def opener(req, timeout=30):
        calls.append(req.full_url)
        if fail_on and fail_on in req.full_url:
            raise urllib.error.HTTPError(req.full_url, 500, 'boom', {}, None)
        # 60 distinct items per query, topics echo the queried category.
        import urllib.parse as up
        q = up.parse_qs(up.urlparse(req.full_url).query)['q'][0]
        topic = q.split('topic:')[1].split()[0] if 'topic:' in q else 'productivity'
        base = abs(hash(q)) % 100000
        return FakeResponse(dict(total_count=60, incomplete_results=False,
                                 items=[raw_item(base + i, topic) for i in range(60)]))
    opener.calls = calls
    return opener


class Generator(unittest.TestCase):
    def test_build_covers_every_category(self):
        index = bx.build(per_category=60, opener=fake_opener(),
                         sleep=lambda s: None)
        counts = bx.validate(index)
        self.assertEqual(set(counts), {c['id'] for c in bx.CATEGORIES})
        self.assertTrue(all(n >= 60 for n in counts.values()))
        item = index['items'][0]
        for field in ('id', 'desc', 'stars', 'license', 'language', 'topics',
                      'categories', 'platforms', 'avatar', 'created', 'updated'):
            self.assertIn(field, item)

    def test_android_categories_tagged_android(self):
        index = bx.build(per_category=60, opener=fake_opener(),
                         sleep=lambda s: None)
        ai = [x for x in index['items'] if 'gallery' in x['categories']]
        self.assertTrue(ai and all('android' in x['platforms'] for x in ai))

    def test_quota_wait_then_success(self):
        state = {'n': 0}
        waits = []

        def opener(req, timeout=30):
            state['n'] += 1
            if state['n'] == 1:
                raise urllib.error.HTTPError(
                    req.full_url, 403, 'rate', {'X-RateLimit-Remaining': '0',
                                                'Retry-After': '2'}, None)
            return FakeResponse(dict(items=[raw_item(1, 'music')]))

        items, _ = bx.fetch_search('topic:music', 60, opener=opener,
                                   sleep=waits.append)
        self.assertEqual(len(items), 1)
        self.assertEqual(waits, [3])

    def test_failed_generation_keeps_last_good_index(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / 'explore-index.json'
            good = bx.build(per_category=60, opener=fake_opener(),
                            sleep=lambda s: None)
            self.assertTrue(bx.publish(good, out))
            before = out.read_bytes()
            with self.assertRaises(bx.IndexError_):
                bx.build(per_category=60, opener=fake_opener(fail_on='database'),
                         sleep=lambda s: None)
            self.assertEqual(out.read_bytes(), before)

    def test_thin_index_refused_and_old_kept(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / 'explore-index.json'
            good = bx.build(per_category=60, opener=fake_opener(),
                            sleep=lambda s: None)
            bx.publish(good, out)
            before = out.read_bytes()
            thin = dict(good, items=good['items'][:30])
            with self.assertRaises(bx.IndexError_):
                bx.publish(thin, out)
            self.assertEqual(out.read_bytes(), before)
            self.assertFalse((Path(folder) / 'explore-index.json.tmp').exists())

    def test_unchanged_index_not_rewritten(self):
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder) / 'explore-index.json'
            good = bx.build(per_category=60, opener=fake_opener(),
                            sleep=lambda s: None)
            bx.publish(good, out)
            again = dict(good, generated_at='2999-01-01T00:00:00Z')
            self.assertFalse(bx.publish(again, out))

    def test_shipped_index_is_valid(self):
        shipped = Path(__file__).resolve().parent.parent / 'explore-index.json'
        if not shipped.exists():
            self.skipTest('index not generated yet')
        index = json.loads(shipped.read_text(encoding='utf-8'))
        counts = bx.validate(index)
        self.assertGreaterEqual(len(index['items']), 1000)
        self.assertGreaterEqual(counts['artificial-intelligence'], 60)


if __name__ == '__main__':
    unittest.main()
