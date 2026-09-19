# Hanqing Zhang — Academic Homepage

A privacy-safe Jekyll starter for `https://hanqing2025.github.io`.

## Publish

From this folder, run:

```bash
git init
git branch -M main
git add .
git commit -m "Create academic homepage"
git remote add origin https://github.com/hanqing2025/hanqing2025.github.io.git
git push -u origin main
```

GitHub Pages should build the Jekyll site from the `main` branch. If it does not appear after a few minutes, open repository **Settings → Pages**, choose **Deploy from a branch**, then select `main` and `/ (root)`.

## Add a blog post

Create `_posts/YYYY-MM-DD-title.md` with:

```yaml
---
title: "Post title"
excerpt: "Short summary"
read_time: 8
---

Write the post in Markdown here.
```

## Personalize

- Replace the placeholders in `_layouts/default.html`.
- Edit `index.md`, `research.md`, `publications.md`, and `cv.md`.
- Replace the `HZ` avatar placeholder with an image when ready.
