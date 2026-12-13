# tclemans.github.io

A public, no-login home for small games and tools. Everything is plain static HTML: no build step, no server, no tracking. After the first visit, a service worker keeps the whole site working offline.

## Layout

```
index.html          home page (renders the list from apps.js)
apps.js             the list of apps shown on the home page
sw.js               offline cache
assets/             shared CSS, favicon, self-hosted fonts, offline.js
apps/<slug>/        one folder per app, each with its own index.html
projects/<slug>/    screenshots and icon for a project in the Projects section
skyjo/ dino/ kitten/ spell/  short links that redirect to the full app paths
blog/               blog index and one folder per post (blog/<slug>/index.html)
cyber-hygiene/      redirect from the post's old URL to blog/cyber-hygiene/
```

## Add a new app or game

1. Create `apps/<slug>/index.html`. Keep it self-contained (inline CSS and JS is fine).
   - Save any progress with `localStorage`, not a server.
   - For the Baloo 2 or Fredoka fonts, link `../../assets/fonts/fonts.css` instead of Google Fonts.
   - Add `<script src="../../assets/offline.js"></script>` before `</body>` so it works offline.
   - Optional: an `icon.svg` in the same folder and a link back to `../../`.
2. Add an entry to `apps.js` with a `category` (`tools` or `games`). To start a new section, add it to `CATEGORIES` in the same file.
3. Bump `CACHE_VERSION` in `sw.js`.
4. Optional short link: copy `skyjo/index.html` to `<short>/index.html` and change the three paths and the title.
5. Commit and push to `main`. GitHub Pages publishes it within a minute or two.

To preview locally: `python3 -m http.server` in this folder, then open http://localhost:8000.

## Add a blog post

1. Copy `blog/cyber-hygiene/index.html` to `blog/<slug>/index.html` and replace the title, date, description, image and article body.
2. Add the post to the top of the list in `blog/index.html`, and swap it into the Blog section of `index.html` if it should show on the home page.
3. Add `blog/<slug>/` and `blog/<slug>/index.html` to `CORE` in `sw.js` and bump `CACHE_VERSION`.

## Add a project

Projects are bigger things that don't run on this site (like Riparr). Put an icon and a few screenshots (WebP, about 1600px wide for desktop and 780px for phone) in `projects/<slug>/`, then add an entry to `PROJECTS` at the bottom of `apps.js` with its labels, a short description, and each screenshot's size. Add `link` if there's a public repo or demo.

## Custom domain

The site is served at tclemans.github.io for now. To switch to timclemans.com, set these DNS records in Cloudflare first:

| Type | Name | Content |
|------|------|---------|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| AAAA | @ | 2606:50c0:8000::153 |
| AAAA | @ | 2606:50c0:8001::153 |
| AAAA | @ | 2606:50c0:8002::153 |
| AAAA | @ | 2606:50c0:8003::153 |
| CNAME | www | tclemans.github.io |

Set them to "DNS only" (grey cloud). Once they're in place, add a file named `CNAME` at the root containing just `timclemans.com` (or enter the domain under Settings → Pages), wait for the HTTPS certificate, then turn on Enforce HTTPS. Add the CNAME only after DNS is set: until then it would send github.io visitors to a domain that doesn't resolve. All links in the site are relative, so nothing else changes.
