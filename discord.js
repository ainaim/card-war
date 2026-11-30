const api = 'https://discord.com/api/v10';

// Only the server exchanges the authorization code and verifies the user's identity.
export async function discordPlayer(code) {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const secret = process.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !secret) throw Error('Discord sign-in is not configured on this server.');
  if (typeof code !== 'string' || !code || code.length > 512) throw Error('Invalid authorization code.');
  const response = await fetch(api + '/oauth2/token', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({client_id:clientId, client_secret:secret, grant_type:'authorization_code', code})
  });
  if (!response.ok) throw Error('Discord authorization expired. Reopen the Activity to try again.');
  const {access_token} = await response.json();
  const who = await fetch(api + '/users/@me', {
    signal: AbortSignal.timeout(10000), headers: {Authorization:'Bearer ' + access_token}
  });
  if (!who.ok) throw Error('Discord could not confirm your identity.');
  const user = await who.json();
  return {id:user.id, name:user.global_name || user.username, access_token};
}
