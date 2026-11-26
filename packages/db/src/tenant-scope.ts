/* Tenant scope as a Kysely plugin (TENANCY_MODEL section 3 layer 2; DATA_MODEL section 1-3).
   For one tenant it rewrites every query before it is compiled:
     SELECT / UPDATE / DELETE  add  <table-or-alias>.tenant_id = :tenant  for every tenant table in FROM,
                               and the same predicate in the ON clause of every joined tenant table
                               (stricter than "both sides equal": each side equals this tenant)
     INSERT                    sets tenant_id on every row; a different tenant_id is an error
     UPDATE ... SET tenant_id  error (rows never move between tenants)
   It fails closed: platform tables (plat_, idn_), tables outside the catalogue, raw SQL statements,
   DDL, INSERT ... SELECT and DELETE ... USING are refused. Subqueries and CTE bodies are scoped too. */
import {
  AliasNode, BinaryOperationNode, ColumnNode, IdentifierNode, JoinNode, OperationNodeTransformer, OperatorNode,
  PrimitiveValueListNode, QueryNode, ReferenceNode, TableNode, ValueListNode, ValueNode, ValuesNode,
  type ColumnUpdateNode, type DeleteQueryNode, type InsertQueryNode, type KyselyPlugin, type OperationNode,
  type PluginTransformQueryArgs, type PluginTransformResultArgs, type QueryResult, type RootOperationNode,
  type SelectQueryNode, type UnknownRow, type UpdateQueryNode,
} from 'kysely';
import { classifyTable } from './tables';
import { toBin } from './uuid';

export const TENANT_COLUMN = 'tenant_id';

export class TenantScopeError extends Error {
  constructor(message: string) { super(`tenant scope: ${message}`); this.name = 'TenantScopeError'; }
}

const ALLOWED_ROOTS = new Set(['SelectQueryNode', 'InsertQueryNode', 'UpdateQueryNode', 'DeleteQueryNode']);

export class TenantScopePlugin implements KyselyPlugin {
  private readonly tenant: Buffer;
  constructor(tenantId: string) { this.tenant = toBin(tenantId); }

  transformQuery({ node }: PluginTransformQueryArgs): RootOperationNode {
    if (!ALLOWED_ROOTS.has(node.kind)) throw new TenantScopeError(`${node.kind} is not allowed through the tenant database (no raw SQL or DDL)`);
    return new Scoper(this.tenant).transformNode(node);
  }

  async transformResult({ result }: PluginTransformResultArgs): Promise<QueryResult<UnknownRow>> { return result; }
}

/* The platform path (DATA_MODEL 1-3, PlatformDb): only plat_ and idn_ tables, never tenant data.
   Used by the platform and identity modules; tenant data is reached through their public APIs. */
export class PlatformOnlyPlugin implements KyselyPlugin {
  transformQuery({ node }: PluginTransformQueryArgs): RootOperationNode {
    if (!ALLOWED_ROOTS.has(node.kind)) throw new TenantScopeError(`${node.kind} is not allowed through the platform database (no raw SQL or DDL)`);
    return new Scoper(null).transformNode(node);
  }
  async transformResult({ result }: PluginTransformResultArgs): Promise<QueryResult<UnknownRow>> { return result; }
}

interface ScopedRef { reference: TableNode }

/* tenant = null: platform mode (only platform tables, nothing added) */
class Scoper extends OperationNodeTransformer {
  private readonly cteNames = new Set<string>();
  constructor(private readonly tenant: Buffer | null) { super(); }

  private predicate(ref: ScopedRef): OperationNode {
    return BinaryOperationNode.create(
      ReferenceNode.create(ColumnNode.create(TENANT_COLUMN), ref.reference),
      OperatorNode.create('='),
      ValueNode.create(this.tenant!),
    );
  }

  private collectCtes(node: { with?: { expressions: ReadonlyArray<{ name: { table: TableNode } }> } }) {
    for (const cte of node.with?.expressions ?? []) this.cteNames.add(cte.name.table.table.identifier.name);
  }

  /* Returns the reference to scope, null for things that are not tables (subqueries, CTEs), or throws */
  private resolve(node: OperationNode): ScopedRef | null {
    let table: TableNode | undefined;
    let alias: string | undefined;
    if (TableNode.is(node)) table = node;
    else if (AliasNode.is(node)) {
      if (!TableNode.is(node.node)) return null; /* aliased subquery: scoped by recursion */
      table = node.node;
      alias = IdentifierNode.is(node.alias) ? node.alias.name : undefined;
    } else return null;

    const name = table.table.identifier.name;
    if (!table.table.schema && this.cteNames.has(name)) return null;
    const cls = classifyTable(name);
    if (this.tenant === null) {
      if (cls !== 'platform') throw new TenantScopeError(`table ${name} is not a platform table (the platform database reaches plat_ and idn_ only)`);
      return null;
    }
    if (cls === 'platform') throw new TenantScopeError(`platform table ${name} is not reachable through the tenant database`);
    if (cls === 'unknown') throw new TenantScopeError(`table ${name} is not in the module catalogue`);
    if (alias) return { reference: TableNode.create(alias) };
    return { reference: table.table.schema ? TableNode.createWithSchema(table.table.schema.name, name) : TableNode.create(name) };
  }

  private scopeFroms<T extends SelectQueryNode | UpdateQueryNode | DeleteQueryNode>(node: T, froms: readonly OperationNode[]): T {
    let out = node;
    for (const f of froms) {
      const ref = this.resolve(f);
      if (ref) out = QueryNode.cloneWithWhere(out, this.predicate(ref));
    }
    return out;
  }

  protected override transformSelectQuery(node: SelectQueryNode, queryId?: Parameters<OperationNodeTransformer['transformNode']>[1]): SelectQueryNode {
    this.collectCtes(node as never);
    const t = super.transformSelectQuery(node, queryId);
    return this.scopeFroms(t, t.from?.froms ?? []);
  }

  protected override transformJoin(node: JoinNode, queryId?: Parameters<OperationNodeTransformer['transformNode']>[1]): JoinNode {
    const j = super.transformJoin(node, queryId);
    const ref = this.resolve(j.table);
    if (!ref) return j;
    return j.on ? JoinNode.cloneWithOn(j, this.predicate(ref)) : JoinNode.createWithOn(j.joinType, j.table, this.predicate(ref));
  }

  protected override transformUpdateQuery(node: UpdateQueryNode, queryId?: Parameters<OperationNodeTransformer['transformNode']>[1]): UpdateQueryNode {
    this.collectCtes(node as never);
    assertNoTenantUpdate(node.updates);
    const t = super.transformUpdateQuery(node, queryId);
    return this.scopeFroms(t, [...(t.table ? [t.table] : []), ...(t.from?.froms ?? [])]);
  }

  protected override transformDeleteQuery(node: DeleteQueryNode, queryId?: Parameters<OperationNodeTransformer['transformNode']>[1]): DeleteQueryNode {
    this.collectCtes(node as never);
    if (node.using) throw new TenantScopeError('DELETE ... USING is not supported');
    if (node.joins?.length) throw new TenantScopeError('DELETE with JOIN is not supported');
    const t = super.transformDeleteQuery(node, queryId);
    return this.scopeFroms(t, t.from.froms);
  }

  protected override transformInsertQuery(node: InsertQueryNode, queryId?: Parameters<OperationNodeTransformer['transformNode']>[1]): InsertQueryNode {
    this.collectCtes(node as never);
    const t = super.transformInsertQuery(node, queryId);
    if (!t.into) throw new TenantScopeError('INSERT without a target table');
    const ref = this.resolve(t.into);
    if (!ref) return t;
    assertNoTenantUpdate(t.onDuplicateKey?.updates);
    if (!t.values || t.values.kind !== 'ValuesNode') throw new TenantScopeError('INSERT ... SELECT and INSERT without VALUES are not supported');
    const columns = t.columns ?? [];
    const idx = columns.findIndex((c) => c.column.name === TENANT_COLUMN);
    const valuesNode = t.values as ValuesNode;
    const rows = valuesNode.values;

    if (idx >= 0) {
      for (const row of rows) {
        const v = PrimitiveValueListNode.is(row) ? row.values[idx] : ValueListNode.is(row) ? valueOf(row.values[idx]) : undefined;
        if (!sameTenant(v, this.tenant!)) throw new TenantScopeError('INSERT with a tenant_id of another tenant');
      }
      return t;
    }
    const newRows = rows.map((row) => {
      if (PrimitiveValueListNode.is(row)) return PrimitiveValueListNode.create([...row.values, this.tenant!]);
      if (ValueListNode.is(row)) return ValueListNode.create([...row.values, ValueNode.create(this.tenant!)]);
      throw new TenantScopeError(`unsupported INSERT row ${(row as OperationNode).kind}`);
    });
    return {
      ...t,
      columns: [...columns, ColumnNode.create(TENANT_COLUMN)],
      values: ValuesNode.create(newRows),
    };
  }
}

function assertNoTenantUpdate(updates: ReadonlyArray<ColumnUpdateNode> | undefined) {
  for (const u of updates ?? []) {
    if (ColumnNode.is(u.column) && u.column.column.name === TENANT_COLUMN) throw new TenantScopeError('tenant_id cannot be updated');
  }
}

const valueOf = (n: OperationNode | undefined): unknown => (n && ValueNode.is(n) ? n.value : undefined);
const sameTenant = (v: unknown, tenant: Buffer) => v instanceof Uint8Array && Buffer.from(v).equals(tenant);
