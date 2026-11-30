# Card War

From this directory, run `npm start` with Node.js 18 or newer. There are no packages to install. The server prints its local and network addresses. Set `PORT` to change the default port of 3000.

Open the game in the host's browser and choose **Host a game**. On another device on the same network, open the host's reachable network address, choose **Join a game**, and enter the five-character room code. Both players must reach the same running server. For play across networks, run the server on a mutually reachable host. With WSL or a VM, the guest IP may need port forwarding on the host computer.

Flip on your turn. Press **Space** or tap **Claim pile** when a ten, pair, sum of ten, or sandwich appears. Suits never matter. Aces are one and face cards only participate in rank matches. The server awards the pile to the first valid claim it receives for the displayed table. The winner adds the cards to the bottom of their deck and flips next.

False claims bury two cards, or the last card available. They never change the visible pattern. A player with an empty deck loses when they need to flip, or when their last flip misses. A matching final flip stays claimable until the next flip or claim.

Refreshing the same tab restores the seat. Leaving an active game concedes it. Restarting the server clears rooms. Disconnected rooms expire after an hour.

Run `npm test` to check the rules.

Enter a display name when hosting or joining. Each table tracks rounds won alongside the players’ remaining cards. Both players can choose **Play again** after a round to keep the same seats and score. Each rematch deals 26 fresh cards per player and alternates who opens. Leaving an active game awards the opponent a win and ends the series.
