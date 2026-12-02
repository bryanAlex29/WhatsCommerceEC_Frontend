import {companyEntry} from '../src/auth/company-entry';
const row={companyId:'synthetic',tradeName:'Synthetic',status:'ACTIVE' as const,role:'SELLER' as const};
it('solo afirma una empresa con listado cargado, una fila y cursor nulo',()=>{
  expect(companyEntry({listLoaded:false,companies:[],nextCursor:null})).toBe('unknown');
  expect(companyEntry({listLoaded:true,companies:[row],nextCursor:'more'})).toBe('unknown');
  expect(companyEntry({listLoaded:true,companies:[row],nextCursor:null})).toBe('single');
  expect(companyEntry({listLoaded:true,companies:[],nextCursor:null})).toBe('empty');
  expect(companyEntry({listLoaded:true,companies:[row,row],nextCursor:'more'})).toBe('multiple');
});
