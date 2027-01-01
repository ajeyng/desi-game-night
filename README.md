# Desi Game Night

A team quiz for family and friends. The host screen goes on a TV or a shared video call. Everyone answers on their own phone, with no app or account needed.

- **Players open:** `https://YOUR-NAME.github.io/desi-game-night/`
- **The host opens:** `https://YOUR-NAME.github.io/desi-game-night/host.html`

## Put it online

1. Sign in to GitHub and create a new **public** repository named `desi-game-night`.
2. Unzip the package. In the repository choose **Add file > Upload files**, drag in all the files from inside the folder (not the folder itself), then choose **Commit changes**.
3. Go to **Settings > Pages**. Under **Build and deployment**, set the source to **Deploy from a branch**, the branch to **main** and the folder to **/ (root)**. Choose **Save**.
4. Wait for the site address to appear on that page. The first time can take up to 10 minutes.

Before the party, play one short game with the host screen on a computer and one phone on mobile data.

## Play

1. Open the host screen, choose the teams, number of questions and time limit, then open the room.
2. Players scan the QR code, or open the player address and type the room code. They enter a name and pick a team.
3. Start the game. The host moves on after each question.

The host can also play by joining from their own phone. Keep the host screen open and awake: it runs the game. If it closes, reopen it on the same device and choose **Resume that game**.

## Scoring

- A correct answer earns 1,000 points, falling to 500 as time runs out. A wrong or missing answer earns 0.
- A team earns the average of its players' points, so uneven teams are fair.
- A phone that has been disconnected for 30 seconds does not count against its team.

## Change the questions

Open `questions.js` on GitHub, choose the pencil icon, edit, and commit. The first answer in each question must be the correct one; the game shuffles them. Team names are typed on the host screen.

## Good to know

- GitHub Pages only serves files, so phones and host exchange messages through a free public MQTT service (EMQX, with HiveMQ and Mosquitto as backups). These come with no uptime guarantee. You can add your own in `config.js`.
- Messages on those services can be read by strangers. Use first names or nicknames only.
- The repository is public, so anyone who reads `questions.js` can see the answers.
- Made for groups of up to 25, and tested at that size in simulated games. The room does not turn people away until 100.
- If phones cannot connect, switch from Wi-Fi to mobile data. Some work and school networks block these services.
