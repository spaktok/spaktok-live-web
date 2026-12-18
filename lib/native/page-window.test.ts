import {it,expect} from 'vitest'
import {appendPage,advanceCursor} from './page-window'
it('preserves local edits and discards duplicates in the same page',()=>{
 const rows=[{id:'a',liked:true}]
 expect(appendPage(rows,[{id:'a',liked:false},{id:'b',liked:true},{id:'b',liked:false}])).toEqual([...rows,{id:'b',liked:true}])
 expect(appendPage(rows,rows)).toBe(rows)
})
it('stops alternating cursors and accepts a fresh session',()=>{
 const seen=new Set<string>()
 expect(['a','b','a','',null].map(c=>advanceCursor(seen,c))).toEqual(['a','b',null,null,null])
 seen.clear()
 expect(advanceCursor(seen,'a')).toBe('a')
})
