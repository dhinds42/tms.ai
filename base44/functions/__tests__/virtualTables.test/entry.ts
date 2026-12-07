import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Virtualizer } from '@tanstack/virtual-core';
import { flattenTableRows, TableScrollContext, VirtualTableBody } from '../../../../src/components/ui/tableVirtualization';
test('flattens fragment rows without losing record keys', () => {
  const rows = flattenTableRows(createElement(Fragment, null, createElement('tr', { key: 'load-a' }, createElement('td', null, 'A')), createElement('tr', { key: 'load-b' }, createElement('td', null, 'B'))));
  expect(rows).toHaveLength(2);expect(rows[0].key).not.toBe(rows[1].key);
});
test('virtualizer limits the render window for 1000 rows', () => {
  const v = new Virtualizer({count:1000,getScrollElement:()=>null,estimateSize:()=>48,initialRect:{width:1000,height:480},overscan:8,scrollToFn:()=>{},observeElementRect:()=>()=>{},observeElementOffset:()=>()=>{}});
  expect(v.getVirtualItems().length).toBeGreaterThan(0);expect(v.getVirtualItems().length).toBeLessThan(40);expect(v.getTotalSize()).toBe(48000);
});
test('full-access/print mode renders all rows and preserves native table semantics', () => {
  const rows = Array.from({length:150},(_,i)=>createElement('tr',{key:i},createElement('td',null,`Load ${i}`)));
  const html = renderToStaticMarkup(createElement(TableScrollContext.Provider,{value:{scrollRef:{current:null},forceAll:true,setVirtualized:()=>{}}},createElement('table',null,createElement(VirtualTableBody,null,rows))));
  expect(html.match(/<tr/g)).toHaveLength(150);expect(html).toContain('Load 149');expect(html).not.toContain('<div');
});
