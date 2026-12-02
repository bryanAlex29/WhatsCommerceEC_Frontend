/* global __dirname */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
for(const file of ['src/navigation/AppNavigator.tsx','src/screens/PasswordRecoveryScreen.tsx','src/catalog/CatalogNavigator.tsx']) {
  test(`no activa traits nativos de barra por pantalla en ${file}`,()=>{
    assert.doesNotMatch(readFileSync(resolve(__dirname,'..',file),'utf8'),/\bstatusBar(?:Style|Hidden|Animation|Color|Translucent)\s*[:=]/);
  });
}
