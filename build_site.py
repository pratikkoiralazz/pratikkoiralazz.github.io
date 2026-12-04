import html
import json
import re
import shutil
import subprocess
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote


ROOT = Path(__file__).resolve().parent
SITE = ROOT / "_site"
POSTS_DIR = ROOT / "posts"
SITE_URL = "https://pratikkoiralazz.github.io"
SITE_NAME = "Pratik Koirala"
LOGO_URL = f"{SITE_URL}/logo1.jfif"

LEGACY_METADATA = {
    "the-mathematics-of-human-worth.md": {
        "title": "The Mathematics of Human Worth",
        "desc": "An existential reflection on human value",
        "date": "3rd Dec 2026",
        "sort_date": "2026-12-03",
        "tag": "civic",
    },
    "the-unnecessity-of-existence.md": {
        "title": "The Unnecessity of Existence",
        "desc": "An existential reflection on consciousness",
        "date": "2nd Dec 2026",
        "sort_date": "2026-12-02",
        "tag": "civic",
    },
    "a-convincing-mistake.md": {
        "title": "The Universe Has No Documentation",
        "desc": "An Accident Called Life",
        "date": "8th oct 2026",
        "sort_date": "2026-10-08",
        "tag": "civic",
    },
    "rust-sikdai-withrajansir.md": {
        "title": "rust sikdai with rajansir",
        "desc": "offer us rust project",
        "date": "29th Sep 2026",
        "sort_date": "2026-09-29",
        "tag": "tech",
    },
    "living-a-life.md": {
        "title": "Why Live a Life?",
        "desc": "A quick reflection on purpose",
        "date": "26th Sep 2026",
        "sort_date": "2026-09-26",
        "tag": "tech",
    },
    "civic-tech-impact.md": {
        "title": "Building Civic Tech for Local Impact",
        "desc": "Lessons from RateMyPalika & Report2Clean",
        "date": "25th Sep 2026",
        "sort_date": "2026-09-25",
        "tag": "civic",
    },
}


class HTMLTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def slugify(value):
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def markdown_plain_text(value):
    value = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", value)
    value = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", value)
    parser = HTMLTextExtractor()
    parser.feed(value)
    value = " ".join(parser.parts)
    value = re.sub(r"(`+|\*+|_+|~+)", "", value)
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


def post_title(markdown, filename):
    for line in markdown.splitlines():
        match = re.match(r"^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$", line)
        if match:
            title = markdown_plain_text(match.group(1))
            if title:
                return title
    return " ".join(part.capitalize() for part in Path(filename).stem.split("-"))


def post_description(markdown):
    paragraph = []
    in_code_block = False
    for line in markdown.splitlines():
        if line.strip().startswith("```"):
            in_code_block = not in_code_block
            continue
        if in_code_block:
            continue
        if not line.strip():
            if paragraph:
                break
            continue
        if re.match(r"^\s{0,3}#{1,6}\s+", line):
            continue
        paragraph.append(line.strip())

    text = markdown_plain_text(" ".join(paragraph))
    if not text:
        return "A post by Pratik Koirala."
    if len(text) <= 160:
        return text
    return text[:157].rsplit(" ", 1)[0] + "..."


def last_modified_date(path):
    result = subprocess.run(
        ["git", "log", "-1", "--format=%cs", "--", str(path.relative_to(ROOT))],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode == 0 and result.stdout.strip():
        try:
            return date.fromisoformat(result.stdout.strip())
        except ValueError:
            pass
    return date.today()


def format_date(value):
    day = value.day
    suffix = "th" if 11 <= day % 100 <= 13 else {1: "st", 2: "nd", 3: "rd"}.get(day % 10, "th")
    return f"{day}{suffix} {value.strftime('%b %Y')}"


def post_tag(title, description, markdown):
    text = f"{title} {description} {markdown}".lower()
    civic_terms = ("civic", "municipal", "ward ", "governance", "report2clean", "ratemypalika")
    return "civic" if any(term in text for term in civic_terms) else "tech"


def collect_posts():
    metadata_path = ROOT / "posts.json"
    try:
        configured_posts = json.loads(metadata_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise ValueError(f"Post metadata is not valid JSON: {metadata_path}") from error
    if not isinstance(configured_posts, list):
        raise ValueError("Post metadata must be a JSON array")

    metadata_by_file = {}
    for post in configured_posts:
        if not isinstance(post, dict) or not isinstance(post.get("file"), str):
            raise ValueError("Each post metadata entry must include a string file")
        filename = post["file"]
        if filename in metadata_by_file:
            raise ValueError(f"Duplicate post metadata entry for {filename}")
        for field in ("slug", "title", "desc", "date", "sort_date", "tag"):
            if field in post and not isinstance(post[field], str):
                raise ValueError(f"Post metadata field {field!r} must be a string for {filename}")
        metadata_by_file[filename] = post

    posts_by_file = {}
    new_posts = []
    used_slugs = set()
    for path in sorted(POSTS_DIR.glob("*.md")):
        markdown = path.read_text(encoding="utf-8")
        configured = metadata_by_file.get(path.name, {})
        legacy = LEGACY_METADATA.get(path.name, {})
        slug = configured.get("slug") or slugify(path.stem)
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError(
                f"Post slug must contain lowercase letters, digits, or hyphens: {path.name}"
            )
        if slug in used_slugs:
            raise ValueError(f"Multiple Markdown posts produce the same URL slug: {slug}")
        used_slugs.add(slug)

        title = configured.get(
            "title", legacy.get("title") or post_title(markdown, path.name)
        )
        description = configured.get(
            "desc", legacy.get("desc") or post_description(markdown)
        )
        modified = last_modified_date(path)
        post = {
            "file": path.name,
            "slug": slug,
            "title": title,
            "desc": description,
            "date": configured.get("date", legacy.get("date") or format_date(modified)),
            "sort_date": configured.get(
                "sort_date", legacy.get("sort_date") or modified.isoformat()
            ),
            "tag": configured.get(
                "tag", legacy.get("tag") or post_tag(title, description, markdown)
            ),
        }
        posts_by_file[path.name] = post
        if path.name not in metadata_by_file:
            new_posts.append(post)

    missing_files = metadata_by_file.keys() - posts_by_file.keys()
    if missing_files:
        names = ", ".join(sorted(missing_files))
        raise ValueError(f"Post metadata has no matching Markdown files: {names}")

    new_posts.sort(key=lambda post: (post["sort_date"], post["title"]), reverse=True)
    posts = new_posts + [posts_by_file[post["file"]] for post in configured_posts]
    return posts


def render_permalink(post):
    title = html.escape(post["title"], quote=True)
    description = html.escape(post["desc"], quote=True)
    slug = quote(post["slug"], safe="-")
    url = f"{SITE_URL}/posts/{slug}.html"
    escaped_url = html.escape(url, quote=True)
    return f"""<!DOCTYPE html>
<!-- Generated by build_site.py; do not edit. -->
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title} | {SITE_NAME}</title>
  <meta name="description" content="{description}">
  <link rel="canonical" href="{escaped_url}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="{SITE_NAME}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="{escaped_url}">
  <meta property="og:image" content="{LOGO_URL}">
  <meta property="og:image:alt" content="{SITE_NAME} website logo">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="{title}">
  <meta name="twitter:description" content="{description}">
  <meta name="twitter:image" content="{LOGO_URL}">
</head>
<body>
  <p>Opening <strong>{title}</strong>… <a href="../?post={slug}">Continue to the article</a></p>
  <script>window.location.replace('../?post={slug}');</script>
</body>
</html>
"""


def build():
    if SITE.exists():
        shutil.rmtree(SITE)
    SITE.mkdir()

    for path in ROOT.iterdir():
        if path.name.startswith(".") or path.name in {"_site", "post", "posts", "build_site.py"}:
            continue
        destination = SITE / path.name
        if path.is_file():
            shutil.copy2(path, destination)
        elif path.is_dir():
            shutil.copytree(path, destination)

    posts = collect_posts()
    if not posts:
        raise ValueError("No Markdown posts found in the posts directory")

    output_posts = SITE / "posts"
    output_posts.mkdir(exist_ok=True)
    for path in POSTS_DIR.glob("*.md"):
        shutil.copy2(path, output_posts / path.name)
    for post in posts:
        (output_posts / f"{post['slug']}.html").write_text(
            render_permalink(post), encoding="utf-8"
        )

    archive_dir = SITE / "post"
    archive_dir.mkdir()
    archive_html = (SITE / "index.html").read_text(encoding="utf-8")
    archive_html = archive_html.replace(
        "  <title>Pratik Koirala</title>",
        '  <title>Posts | Pratik Koirala</title>\n'
        f'  <link rel="canonical" href="{SITE_URL}/post/">',
        1,
    )
    archive_html = archive_html.replace(
        '<meta name="description" content="Thoughts and writing by Pratik Koirala.">',
        '<meta name="description" content="Posts and writing by Pratik Koirala.">',
        1,
    )
    archive_html = archive_html.replace(
        '<meta property="og:type" content="website">',
        '<meta property="og:type" content="website">\n'
        f'  <meta property="og:url" content="{SITE_URL}/post/">',
        1,
    )
    archive_html = archive_html.replace(
        '<meta property="og:title" content="Pratik Koirala">',
        '<meta property="og:title" content="Posts | Pratik Koirala">',
        1,
    )
    archive_html = archive_html.replace(
        '<meta property="og:description" content="Thoughts and writing by Pratik Koirala.">',
        '<meta property="og:description" content="Posts and writing by Pratik Koirala.">',
        1,
    )
    (archive_dir / "index.html").write_text(archive_html, encoding="utf-8")

    for post in posts:
        post.pop("sort_date")
    (SITE / "posts.json").write_text(
        json.dumps(posts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Built {len(posts)} Markdown posts into {SITE}")
    return posts


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--publish-branch",
        action="store_true",
        help="Copy generated post pages and index to the GitHub Pages source branch",
    )
    arguments = parser.parse_args()
    posts = build()
    if arguments.publish_branch:
        expected_pages = {f"{post['slug']}.html" for post in posts}
        for path in POSTS_DIR.glob("*.html"):
            if path.name not in expected_pages and "<!-- Generated by build_site.py" in path.read_text(encoding="utf-8"):
                path.unlink()
        for post in posts:
            shutil.copy2(SITE / "posts" / f"{post['slug']}.html", POSTS_DIR / f"{post['slug']}.html")
        shutil.copy2(SITE / "posts.json", ROOT / "posts.json")
        archive_dir = ROOT / "post"
        archive_dir.mkdir(exist_ok=True)
        shutil.copy2(SITE / "post" / "index.html", archive_dir / "index.html")
        print("Published generated post pages and archive route to the source branch.")
