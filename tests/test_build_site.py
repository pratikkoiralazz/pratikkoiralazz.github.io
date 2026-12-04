import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import build_site


class CollectPostsTests(unittest.TestCase):
    def test_json_metadata_is_preserved_and_new_markdown_posts_are_added(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory)
            posts_dir = root / "posts"
            posts_dir.mkdir()
            (posts_dir / "existing-post.md").write_text(
                "# Generated title\n\nGenerated description.\n", encoding="utf-8"
            )
            (posts_dir / "new-post.md").write_text(
                "# New post\n\nNew description.\n", encoding="utf-8"
            )
            (root / "posts.json").write_text(
                json.dumps([{
                    "file": "existing-post.md",
                    "slug": "edited-slug",
                    "title": "Edited title",
                    "desc": "Edited description",
                    "date": "4th Dec 2026",
                    "tag": "civic",
                }]),
                encoding="utf-8",
            )

            with patch.object(build_site, "ROOT", root), patch.object(
                build_site, "POSTS_DIR", posts_dir
            ):
                posts = build_site.collect_posts()

        self.assertEqual([post["file"] for post in posts], ["new-post.md", "existing-post.md"])
        self.assertEqual(posts[1]["slug"], "edited-slug")
        self.assertEqual(posts[1]["title"], "Edited title")
        self.assertEqual(posts[1]["desc"], "Edited description")
        self.assertEqual(posts[1]["date"], "4th Dec 2026")
        self.assertEqual(posts[1]["tag"], "civic")
        self.assertEqual(posts[0]["title"], "New post")


if __name__ == "__main__":
    unittest.main()
