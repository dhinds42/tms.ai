import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import FocusManagedDialog from '../src/components/ui/FocusManagedDialog';
import DebouncedSearchInput from '../src/components/ui/DebouncedSearchInput';
import ErrorBoundary from '../src/components/providers/ErrorBoundary';
function Breakable() { const [broken, setBroken] = useState(false); if(broken) throw new Error('Synthetic QA failure'); return <button onClick={()=>setBroken(true)}>Trigger render failure</button>; }
function Harness() { const [open,setOpen]=useState(false),[search,setSearch]=useState(''); return <><a href="#main">Skip to main</a><main id="main" tabIndex={-1}><button onClick={()=>setOpen(true)}>Open test modal</button>{open&&<FocusManagedDialog title="QA modal" onClose={()=>setOpen(false)}><div className="fixed inset-0 bg-white p-4"><button>First modal action</button><input aria-label="Modal input"/><button onClick={()=>setOpen(false)}>Close modal</button></div></FocusManagedDialog>}<DebouncedSearchInput aria-label="Search test" value={search} onChange={e=>setSearch(e.target.value)}/><output data-testid="search-result">{search}</output><ErrorBoundary><Breakable/></ErrorBoundary></main></>; }
createRoot(document.getElementById('root')!).render(<Harness/>);
