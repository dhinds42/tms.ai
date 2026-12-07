export interface RelationRow { id: string; org_id: string; [key: string]: unknown }
export interface LoadRow extends RelationRow { carrier_id?: string; customer_id?: string; driver_id?: string }
interface RelationEntity { filter(query: { org_id: string; id: { $in: string[] } }, sort?: string, limit?: number): Promise<unknown> }
export interface RelationClient { entities: { Carrier: RelationEntity; Customer: RelationEntity; Driver: RelationEntity } }
export async function hydrateLoadRelations(client: RelationClient, orgId: string, loads: LoadRow[]): Promise<Array<LoadRow & { carrier?: RelationRow; customer?: RelationRow; driver?: RelationRow }>> {
  if (typeof orgId !== 'string' || !orgId.trim() || loads.some(load => load.org_id !== orgId)) throw new Error('Verified organization required for load relations');
  async function lookup(entity: RelationEntity, field: 'carrier_id' | 'customer_id' | 'driver_id'): Promise<Map<string, RelationRow>> {
    const ids = [...new Set(loads.map(load => load[field]).filter((id): id is string => typeof id === 'string' && id.length > 0))];
    const rows = new Map<string, RelationRow>();
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      const result = await entity.filter({ org_id: orgId, id: { $in: batch } }, undefined, 100);
      if (!Array.isArray(result)) throw new Error('Invalid relation response');
      for (const value of result as unknown[]) {
        if (typeof value !== 'object' || value === null) throw new Error('Invalid relation row');
        const row = value as RelationRow;
        if (row.org_id !== orgId || !batch.includes(row.id)) throw new Error('Relation ownership mismatch');
        rows.set(row.id, row);
      }
    }
    return rows;
  }
  const [carriers, customers, drivers] = await Promise.all([lookup(client.entities.Carrier, 'carrier_id'), lookup(client.entities.Customer, 'customer_id'), lookup(client.entities.Driver, 'driver_id')]);
  return loads.map(load => ({ ...load, carrier: carriers.get(load.carrier_id ?? ''), customer: customers.get(load.customer_id ?? ''), driver: drivers.get(load.driver_id ?? '') }));
}
