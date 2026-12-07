import { jsPDF } from 'jspdf';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
test('patched jsPDF still generates an actual PDF buffer',()=>{
 const pdf=new jsPDF();pdf.text('Synthetic TMS QA document',10,10);
 const bytes=new Uint8Array(pdf.output('arraybuffer'));
 expect(new TextDecoder().decode(bytes.slice(0,5))).toBe('%PDF-');expect(bytes.length).toBeGreaterThan(100);
});
test('form resolver handles valid Zod 4 data and exposes invalid/NaN input errors',async()=>{
 const schema=z.object({miles:z.number().finite().nonnegative()});
 const resolver=zodResolver(schema);
 const options={fields:{},shouldUseNativeValidation:false,criteriaMode:'all' as const};
 expect((await resolver({miles:100},{},options)).values).toEqual({miles:100});
 expect((await resolver({miles:-1},{},options)).errors.miles).toBeDefined();
 expect((await resolver({miles:NaN},{},options)).errors.miles).toBeDefined();
});
