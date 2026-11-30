# Card War for Discord

A last-player-standing Activity for two to five players. Open Card War together in Discord to share a table and use your Discord display names. The first person seated is the host and chooses **Deal cards** when everyone is in. The same build supports browser play with names and room codes.

## Run locally

Use Node.js 20 or newer. Run `npm ci`, then `npm start`. Open <http://localhost:3000>. To test with friends on the same network, share the host computer’s reachable address and the room code. Set `PORT` to use a different port. Run `npm test` for the rule and multiplayer server tests.

## Launch inside Discord

1. Create a Discord application, enable **Activities**, and enable the desktop and mobile platforms you intend to test. Under **OAuth2**, add the redirect URI used by Discord’s Activity setup guide (for example `https://127.0.0.1`). [Discord Activity setup guide](https://docs.discord.com/developers/activities/building-an-activity)
2. Create a Render Web Service for the `discord` branch of this repository. Use `npm ci` as the build command and `npm start` as the start command. Set `DISCORD_CLIENT_ID` to the application ID and `DISCORD_CLIENT_SECRET` to its OAuth2 client secret in the service’s environment. The server exchanges authorization codes and reads the player’s Discord profile. Only the public application ID is served by the configuration endpoint.
3. In **Activities → URL Mappings**, map the root prefix `/` to that service’s hostname. The page, SDK bundle and game API all use this mapping.
4. Enable Developer Mode in Discord, open the App Launcher, and launch the Activity in a channel. Have your playtesters join the same running Activity. For an early, undistributed Activity, use accounts with access to the developer app. Each launch instance has its own room. [Discord multiplayer guide](https://docs.discord.com/developers/activities/development-guides/multiplayer-experience)

## At the table

Each player gets 26 shuffled cards. Two players use one deck and four use two decks. Three players get 78 cards from two shuffled decks. Five get 130 from three. The unused 26 cards in odd-sized games stay out of play.

Flip on your turn. Anyone still in the round can press **Space** or tap **Claim pile** for a ten, pair, sum of ten, or sandwich. Aces count as one. Face cards can match by rank. The first valid claim received for the visible flip takes the whole pile and flips next. A false claim buries two cards, or the last one available.

A missed final flip eliminates its player. A matching final flip gives them until the next flip or someone else’s claim to recover. Eliminated players can watch. The last player standing earns one win. When everyone still seated chooses **Play again**, the server deals fresh hands and rotates the opener.

Leaving forfeits your seat and puts your remaining cards under the pile. The next seated player takes over if the host leaves. Reopening the same Discord Activity restores your seat during a two-minute disconnect window. In a browser, refresh the same tab to reconnect. Rooms and scores live in the server process and reset when the service restarts.
