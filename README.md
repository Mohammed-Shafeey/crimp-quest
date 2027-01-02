# Crimp Quest

A pixel-RPG styled climbing training tracker. Build your own training sessions and get guided through them, follow a long program whose weights build up by themselves, set your own goals and see whether you're on pace, take on weekly quests and a boss, enter monthly bouldering and lead comps all over the world in seasons of a year, climbed at any gym on its spray wall, routes or boulders, against made-up rivals you can share a podium and swap national team jerseys with, bring home clothes from every country you reach a podium in, test yourself on the wall and the hangboard, level up, and collect gear in a gallery that keeps everything you ever found — all running client-side with no backend.

- **[index.html](index.html)** — self-contained app (React, ReactDOM, and Recharts bundled inline). Open it directly in a browser or serve it via GitHub Pages.
- **[crimp-quest.jsx](crimp-quest.jsx)** — readable JSX source for the same app.
- **[scan/](scan/)** — the wall scanner: finds the holds on a photo of a real spray wall, on the device itself. It also outlines tapped holds for boulder cards. Only loaded when it's needed, and only when the app is served from the web. Its model is described in [scan/model/README.md](scan/model/README.md).

Data is stored locally in the browser; nothing is sent to a server. That includes photos of scanned walls and boulders.
