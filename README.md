# Hanqing Zhang — Academic Homepage

This site uses the [Academic Pages](https://github.com/academicpages/academicpages.github.io) Jekyll template, imported from upstream commit `3d28cd27d0551b3d9dd8132f207538355fbbc7cc`. Public posts, protected posts and the blog editor share the theme's single-page layout. The research diary has its own page and is linked from the navigation and homepage footer.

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

## 博客的阅读权限

在 [Blog](https://hanqing2025.github.io/blog/) 点 **Write** 写新文章。每篇默认公开，勾选 **需要密码才能查看全文** 才会加密这一篇。两类文章都在原来的 Blog 列表中。现有文章的权限保持不变。

写作页支持 Markdown。电脑上可分屏实时预览，手机上可切换编辑和预览。选中文字后用工具栏或 ⌘/Ctrl + B、I、K 加粗、斜体或插入链接。可以直接写表格、嵌套列表、引用和代码块。公开文章发布后由 Jekyll 渲染，预览与加密阅读共用站内的 [Marked](https://github.com/markedjs/marked) 解析器，均不执行 HTML 或加载图片。

- 加密时，请在已连接科研日记的浏览器中输入日记密码。浏览器会在本机核对密码，为每篇文章单独生成盐并加密正文。密码错误或本机没有日记时会停止操作。草稿只保留在当前页面中。
- 标题、日期和锁标记公开，正文的密文也会随站点和 Git 历史公开。请使用强密码，避免在标题中写敏感信息。任何知道密码的人都能读到全文，无需 GitHub 授权。刷新、离开页面或闲置 10 分钟会重新上锁。加密文章支持段落、标题、列表、引用和代码块，不执行 HTML，也不加载图片。
- 可以下载生成的 `.md` 文件提交到 `_posts/`，或在网页上确认权限后通过 [GitHub Contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents) 发布。网页发布使用单独的 GitHub 精细授权令牌，仅给 **hanqing2025.github.io** 的 **Contents** 读写权限。写作页不保存令牌，请勿使用日记令牌。
- 直接把明文写入 `_posts/` 会公开正文。需要保密的文章请在首次提交前加密。已公开的历史版本、RSS 和其他副本无法靠事后加锁收回。

运行 `node --test _tests/blog*.test.mjs` 可验证编辑操作、公开文章生成、加密和解密。

## 私人科研日记

点顶部导航里的 **Diary**（手机上展开菜单），也可以点主页底部的小锁，或直接打开 `/diary/`。日记在浏览器中加密，自动提交到独立的私有仓库 `hanqing2025/research-diary` 的 `main` 分支。页面只接受该仓库的授权，仓库身份或私有状态不匹配时会停止同步。

### 首次连接

1. 已有旧版日记时，先在原来的浏览器里用原密码解锁。首次使用新浏览器时，直接从连接页面开始。
2. 登录 `hanqing2025` 后[创建 GitHub 精细授权令牌](https://github.com/settings/personal-access-tokens/new?name=Research%20Diary&target_name=hanqing2025&contents=write&expires_in=90)。选择 **Only select repositories**，仅勾选 **research-diary**，将 **Contents** 设为 **Read and write**。每台设备可使用不同的令牌名称。详见 [GitHub 的令牌说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)。
3. 在日记页粘贴令牌并连接。新日记需设置至少 12 个字符的独立密码。已有云端记录时输入云端密码。若本机和云端各有一份，按提示验证两份日记并合并，此后使用云端密码。忘记密码无法找回内容。
4. 令牌仅用于向 GitHub API 验证身份，在此浏览器单独加密保存。令牌不会进入日记文件、备份或提交记录。链接预填的有效期是 90 天，到期后点“更新授权”。请勿把令牌发到聊天或写进代码。

### 日常记录和备份

- 输入后自动在本机加密保存，停笔约 4.5 秒后提交密文。点“保存日记”或按 ⌘/Ctrl + S 可立即同步。解锁、重新联网、切回页面时会检查云端，打开的前台页面也会定期刷新。闲置 10 分钟自动锁定。
- 离线时先保存到本机。换设备或清除网站数据前，等待“已同步到 GitHub 私有仓库”。若离线后关闭了页面，请在原设备联网并重新解锁。首次授权和换设备读取日记需要网络。
- 不同日期或同日不同栏目的修改会自动合并。遇到冲突时可以比较两份记录并选择保留的版本。删除会同步到其他设备，历史提交仍保留先前的密文。GitHub 能看到提交时间、提交者和文件大小。
- 建议定期导出加密的 `.diary` 备份，存放在仓库之外。可从私有仓库的历史版本下载 `vault.diary` 作为备份。导入只补入缺少的日期，保留已有同日记录。

The diary runs on HTTPS or a local development server. It keeps the working snapshot and last synchronized ciphertext in IndexedDB. The [GitHub Contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents) writes the same encrypted format used for backups, conditional on the last observed blob SHA. [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey) derives a non-exportable AES-256-GCM key with PBKDF2-SHA-256 ([600,000 iterations](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#pbkdf2) and a random 16-byte salt). Each save uses a [fresh 12-byte IV](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams). The password and key are never written to the database. Use a trusted browser and site build, as scripts running in an unlocked page can read its contents.

Run the diary format and synchronization tests with `node --test _tests/diary*.test.mjs` on Node.js 24.
