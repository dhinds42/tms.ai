import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import FocusManagedDialog from '../src/components/ui/FocusManagedDialog';
import DebouncedSearchInput from '../src/components/ui/DebouncedSearchInput';
import ErrorBoundary from '../src/components/providers/ErrorBoundary';
import AIRecommendationCard from '../src/components/dispatch/AIRecommendationCard';
import { Table, TableHeader, TableHead, TableRow, TableBody, TableCell } from '../src/components/ui/table';
import ServerIntegrationNotice from '../src/components/settings/ServerIntegrationNotice';
function Breakable() { const [broken, setBroken] = useState(false); if(broken) throw new Error('Synthetic QA failure'); return <button onClick={()=>setBroken(true)}>Trigger render failure</button>; }
function Harness() {
 const [open,setOpen]=useState(false),[search,setSearch]=useState(''),[approved,setApproved]=useState(0),[rejected,setRejected]=useState('');
 return <><a href="#main">Skip to main</a><main id="main" tabIndex={-1} className="mx-auto max-w-5xl space-y-4 p-4">
 <button onClick={()=>setOpen(true)}>Open test modal</button>
 {open&&<FocusManagedDialog title="QA modal" onClose={()=>setOpen(false)}><div className="fixed inset-0 bg-white p-4"><button>First modal action</button><input aria-label="Modal input"/><button onClick={()=>setOpen(false)}>Close modal</button></div></FocusManagedDialog>}
 <DebouncedSearchInput aria-label="Search test" value={search} onChange={e=>setSearch(e.target.value)}/><output data-testid="search-result">{search}</output>
 <ErrorBoundary><Breakable/></ErrorBoundary>
 <div data-testid="reject-card"><AIRecommendationCard loadId="qa-reject" suggestedTruckId="qa-truck" marginPercent={25} hosCompliant={true} onApprove={()=>setApproved(v=>v+1)} onReject={reason=>setRejected(reason)}/></div>
 <div data-testid="blocked-card"><AIRecommendationCard loadId="qa-hos" suggestedTruckId="qa-truck" marginPercent={25} hosCompliant={false} onApprove={()=>setApproved(v=>v+1)} onReject={()=>{}}/></div>
 <output data-testid="approved-count">{approved}</output><output data-testid="rejection-reason">{rejected}</output>
 <div data-testid="long-table"><Table><TableHeader><TableRow><TableHead>Load</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>{Array.from({length:1000},(_,i)=><TableRow key={i}><TableCell>Synthetic Load {i}</TableCell><TableCell>available</TableCell></TableRow>)}</TableBody></Table></div>
 <ServerIntegrationNotice name="QA integration"/>
 </main></>;
}
createRoot(document.getElementById('root')!).render(<Harness/>);
