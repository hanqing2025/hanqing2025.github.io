# Hanqing Zhang — Academic Homepage

This site uses the [Academic Pages](https://github.com/academicpages/academicpages.github.io) Jekyll template, imported from upstream commit `3d28cd27d0551b3d9dd8132f207538355fbbc7cc`. The research diary has its own page, styles, and JavaScript, with a link in the homepage footer.

## Edit the site

- Site title, sidebar, and links: `_config.yml`
- Main navigation: `_data/navigation.yml`
- Homepage and other pages: `_pages/`
- Blog posts: `_posts/YYYY-MM-DD-title.md`
- Publications: add Markdown files under `_publications/` when available
- Profile picture: replace `images/profile.png`

The current text contains placeholders inherited from the previous starter site. Replace them with verified personal information before publishing.

## Preview locally

Install Ruby 3.2 and Bundler, then run:

```bash
bundle install
bundle exec jekyll serve
```

Open `http://localhost:4000`.

For GitHub Pages, publish the `main` branch from the repository root in **Settings → Pages**. The site URL is `https://hanqing2025.github.io`.

## 私人科研日记

在主页底部点小锁，或直接打开 `/diary/`。首次使用请在自己的设备上设置至少 12 个字符的独立密码。请妥善保管密码，忘记后无法找回日记，备份也需要密码。

- 解锁后默认打开本地日期的记录，可选日期补写、搜索和修改。输入后自动保存，也可按 ⌘/Ctrl + S。离开电脑前点“锁定”，闲置 10 分钟也会自动锁定。
- 页面入口公开。每个浏览器配置和网站来源都有各自的日记。密码和正文不会提交到 GitHub。请避免无痕窗口，清除网站数据可能丢失全部本机记录。
- 定期点“导出备份”，将加密的 `.diary` 文件存到仓库之外。换设备、换浏览器或从本地预览切换到正式站点时，在新页面点“从加密备份恢复”。如果已有日记，解锁后点“导入备份”，只补入本机缺少的日期，保留本机同日记录。各设备不会自动同步。

The diary runs on HTTPS or a local development server. It stores a single encrypted snapshot in IndexedDB and uses the same format for backups. [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey) derives a non-exportable AES-256-GCM key with PBKDF2-SHA-256 ([600,000 iterations](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#pbkdf2) and a random 16-byte salt). Each save uses a [fresh 12-byte IV](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams). The password and key are never written to the database. Use a trusted browser and site build, as scripts running in an unlocked page can read its contents.

Run the diary format tests with `node --test _tests/diary-vault.test.mjs` on Node.js 24.
