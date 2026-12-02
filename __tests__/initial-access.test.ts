import { ApiError, NetworkError, type Transport } from '../src/api/client';
import { initialGrant } from '../src/auth/initial-access';
import { Session } from '../src/auth/session';
import type { SecureStorage } from '../src/auth/secureStorage';
const grant = { action:'CHANGE_INITIAL_PASSWORD',changeToken:'A'.repeat(43),expiresAt:'2026-12-03T12:00:00.000Z' };
function fixture() {
  const storage: jest.Mocked<SecureStorage> = { read:jest.fn(async () => null),write:jest.fn<Promise<void>,[string]>(async () => {}),clear:jest.fn(async () => {}) };
  const transport = jest.fn<ReturnType<Transport>,Parameters<Transport>>().mockResolvedValue(grant);
  return { storage,transport,session:new Session(storage,transport) };
}
it('restricted response never becomes a session, storage token or commercial request',async () => {
  const f = fixture(); await f.session.login('initial@example.test','SyntheticTemporary!');
  expect(f.session.getSnapshot().initialRequired).toBe(true); expect(f.session.getSnapshot().user).toBeNull();
  expect(f.storage.write).not.toHaveBeenCalled(); expect(f.transport).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(f.session.getSnapshot())).not.toContain(grant.changeToken);
  await expect(f.session.get('/me/companies')).rejects.toMatchObject({ status:401 });
});
it('validates strict discriminant and rejects mixed session/grant DTO',() => {
  for (const patch of [{ action:'OTHER' },{ accessToken:'e30.e30.synthetic' },{ changeToken:'bad' },{ expiresAt:'bad' }]) expect(() => initialGrant({ ...grant,...patch })).toThrow();
});
it('final change uses restricted endpoint once, success requires new login',async () => {
  const f = fixture(); await f.session.login('initial@example.test','SyntheticTemporary!'); f.transport.mockResolvedValue(undefined);
  await f.session.completeInitial('SyntheticFinal!','SyntheticFinal!');
  expect(f.transport).toHaveBeenLastCalledWith('/auth/initial-access/complete',expect.objectContaining({ method:'POST',body:{ email:'initial@example.test',changeToken:grant.changeToken,password:'SyntheticFinal!' } }));
  expect(f.session.getSnapshot().initialRequired).toBe(false); expect(f.session.getSnapshot().user).toBeNull(); expect(f.storage.write).not.toHaveBeenCalled();
});
it('does not submit mismatching/invalid final passwords',async () => {
  const f = fixture(); await f.session.login('initial@example.test','SyntheticTemporary!');
  await f.session.completeInitial('weak','weak'); await f.session.completeInitial('SyntheticFinal!','Other!'); expect(f.transport).toHaveBeenCalledTimes(1);
});
it('background destroys grant and cannot restore it by a late reply',async () => {
  const f = fixture(); await f.session.login('initial@example.test','SyntheticTemporary!'); f.session.suspendContext();
  expect(f.session.getSnapshot().initialRequired).not.toBe(true); await f.session.completeInitial('SyntheticFinal!','SyntheticFinal!'); expect(f.transport).toHaveBeenCalledTimes(1);
});
it('late restricted login after background is discarded',async () => {
  const f = fixture(); let resolve!:(v:unknown) => void; f.transport.mockReturnValueOnce(new Promise(done => { resolve=done; }));
  const pending = f.session.login('initial@example.test','SyntheticTemporary!'); f.session.suspendContext(); resolve(grant); await pending;
  expect(f.session.getSnapshot().initialRequired).not.toBe(true); expect(f.storage.write).not.toHaveBeenCalled();
});
it('background during secure storage cleanup cannot publish the grant later',async()=>{
  const f=fixture();let finish!:()=>void;f.storage.clear.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));
  const pending=f.session.login('initial@example.test','SyntheticTemporary!');
  while(!finish) await Promise.resolve();
  f.session.suspendContext();finish();await pending;
  expect(f.session.getSnapshot().initialRequired).not.toBe(true);expect(f.storage.write).not.toHaveBeenCalled();
});
it.each([new NetworkError(),new ApiError(0,''),new ApiError(503,'SERVICE_TEMPORARILY_UNAVAILABLE')])('uncertain final result is never replayed',async error => {
  const f = fixture(); await f.session.login('initial@example.test','SyntheticTemporary!'); f.transport.mockRejectedValue(error);
  await f.session.completeInitial('SyntheticFinal!','SyntheticFinal!'); await f.session.completeInitial('SyntheticFinal!','SyntheticFinal!');
  expect(f.transport).toHaveBeenCalledTimes(2); expect(f.session.getSnapshot().initialRequired).toBe(false);
});
