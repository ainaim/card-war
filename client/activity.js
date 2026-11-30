import { DiscordSDK } from '@discord/embedded-app-sdk';

let sdk;

export async function joinActivity() {
  const config = await fetch('/api/config').then(r => r.json());
  if (!config.clientId) throw Error('Set DISCORD_CLIENT_ID on the game server to launch this Activity.');
  sdk ??= new DiscordSDK(config.clientId, {disableConsoleLogOverride:true});
  await sdk.ready();
  const {code} = await sdk.commands.authorize({
    client_id:config.clientId, response_type:'code', state:'', prompt:'none', scope:['identify']
  });
  const response = await fetch('/api/activity', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({code, instance:sdk.instanceId})
  });
  const session = await response.json();
  if (!response.ok) throw Error(session.error);
  if (!await sdk.commands.authenticate({access_token:session.access_token})) {
    throw Error('Reopen Card War to finish Discord sign-in.');
  }
  return session.seat;
}
