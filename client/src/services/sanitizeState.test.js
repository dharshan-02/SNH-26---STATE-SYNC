import {describe,expect,it} from 'vitest'
import {sanitizeState} from './sanitizeState'
describe('sanitizeState',()=>{it('removes sensitive fields recursively',()=>{expect(sanitizeState({page:'editor',token:'secret',form:{password:'secret',title:'draft'},items:[{cookie:'x',value:1}]})).toEqual({page:'editor',form:{title:'draft'},items:[{value:1}]})})})
