# Gold Goblin website

The website for [Gold Goblin](https://tainamalave.github.io/gold-goblin-site/), a Discord bot that tracks the World of Warcraft Token price and alerts your server or DMs you when it hits your target.

It's plain HTML and CSS with no build step, published with GitHub Pages from the `main` branch.

| File | Page |
| --- | --- |
| `index.html` | The main page: what the bot does, its features, commands and the "Add to Discord" button |
| `privacy.html` | Privacy Policy |
| `terms.html` | Terms of Service |
| `price.html` | Token price: the live price, the goblin's verdict, and the hours it paid the most |
| `assets/styles.css` | Shared styles for all the pages |
| `assets/site.js` | Main page extras: scroll-in animations and the poke-the-goblin easter egg |
| `assets/price.js` | Fills in the Token price page from the saved prices |
| `assets/gold-goblin-icon.PNG` | The original Gold Goblin icon |
| `assets/icon-256.png`, `icon-512.png`, `favicon-64.png` | Smaller copies of the icon used by the pages |

## Token prices

The Token price page can't call Blizzard's API itself, since that needs a secret key. Instead, the Gold Goblin bot saves the last 30 days of prices for every region and publishes them as `prices.json` on this repo's `data` branch, and the page reads that file from `raw.githubusercontent.com`. The bot's `src/price-history.js` does this, using the `SITE_GITHUB_TOKEN` and `SITE_GITHUB_REPO` settings in its `.env`.

Blizzard's terms don't allow keeping their data longer than 30 days, so the bot deletes older prices on every check. The `data` branch is replaced with a single commit each time, so old prices don't stay in its history. Don't merge the `data` branch into `main`.

If the bot is offline, the page keeps showing the last published prices with their "Updated" time.

To preview the page with your own data file, put it in this folder and open `price.html?data=yourfile.json`.

## Previewing

To preview locally, open `index.html` in a browser. To publish a change, push to `main`. GitHub Pages updates within a minute or two.
