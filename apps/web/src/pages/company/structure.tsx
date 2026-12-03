import { useState } from 'react';
import { Building, Pencil, Plus } from 'lucide-react';
import { Badge, Button, Code, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { LegalEntity, OrgUnit } from '@/lib/types';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, StatusBadge } from '../common';

/* Legal structure (company-core 3.4): legal entities and the tree of organisational units under each. */
export function StructurePage() {
  const { t, fmt } = useT();
  const { can } = useReady();
  const r = useResource(async (signal) => {
    const [le, ou] = await Promise.all([
      can('company-core.legal-entity.view') ? api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal }) : Promise.resolve({ items: [] }),
      can('company-core.org-unit.view') ? api<{ items: OrgUnit[] }>('GET', '/company-core/org-units', { signal }) : Promise.resolve({ items: [] }),
    ]);
    return { entities: le.items, units: ou.items };
  }, [], ['structure']);
  const [newEntity, setNewEntity] = useState(false);
  const [editEntity, setEditEntity] = useState<LegalEntity | null>(null);
  const [newUnit, setNewUnit] = useState<{ legalEntityId: string; parentId: string | null } | null>(null);
  return (
    <Shell crumbs={[{ label: t.nav.company }, { label: t.nav.structure }]}>
      <PageHeader title={t.company.structureTitle}>
        {can('company-core.legal-entity.manage') && <Button variant="primary" onClick={() => setNewEntity(true)}><Plus className="size-4" />{t.company.newLegalEntity}</Button>}
      </PageHeader>
      <Loaded r={r}>{({ entities, units }) => (
        <div className="flex flex-col gap-4">
          {entities.map((le) => {
            const mine = units.filter((u) => u.legalEntityId === le.id);
            return (
              <Panel key={le.id} icon={<Building />} title={le.name} meta={fill(t.company.unitCount, { n: fmt.num(mine.length) })}
                actions={<>
                  <Badge variant="outline"><span dir="ltr">{le.country} · {le.currency}</span></Badge><StatusBadge status={le.status} />
                  {le.registrationNo && <Badge variant="outline">{t.print.regNo}: <span dir="ltr">{le.registrationNo}</span></Badge>}
                  {can('company-core.legal-entity.manage') && <Button size="sm" variant="ghost" onClick={() => setEditEntity(le)}><Pencil className="size-3.5" />{t.print.editEntity}</Button>}
                  {can('company-core.org-unit.manage') && <Button size="sm" variant="secondary" onClick={() => setNewUnit({ legalEntityId: le.id, parentId: null })}><Plus className="size-3.5" />{t.company.newOrgUnit}</Button>}
                </>}>
                {mine.length === 0 ? <p className="text-sm text-fg-2">{t.company.noUnits}</p> : <UnitTree units={mine} parentId={null} depth={0} onAdd={can('company-core.org-unit.manage') ? (parentId) => setNewUnit({ legalEntityId: le.id, parentId }) : undefined} />}
              </Panel>
            );
          })}
          <NewEntityDialog open={newEntity} onOpenChange={setNewEntity} />
          {editEntity && <EditEntityDialog key={editEntity.id} le={editEntity} onClose={() => setEditEntity(null)} />}
          {newUnit && <NewUnitDialog key={`${newUnit.legalEntityId}:${newUnit.parentId}`} init={newUnit} entities={entities} units={units} onClose={() => setNewUnit(null)} />}
        </div>
      )}</Loaded>
    </Shell>
  );
}

function UnitTree({ units, parentId, depth, onAdd }: { units: OrgUnit[]; parentId: string | null; depth: number; onAdd?: (parentId: string) => void }) {
  const { t } = useT();
  const children = units.filter((u) => u.parentId === parentId).sort((a, b) => a.code.localeCompare(b.code));
  if (!children.length) return null;
  return (
    <ul className={depth ? 'ms-5 border-s border-line ps-3' : ''}>
      {children.map((u) => (
        <li key={u.id}>
          <div className="group flex h-9 items-center gap-2 text-sm">
            <Code className="text-xs">{u.code}</Code><span className="min-w-0 truncate">{u.name}</span>
            {u.status !== 'active' && <StatusBadge status={u.status} />}
            {onAdd && <Button size="icon-xs" variant="ghost" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={t.company.newOrgUnit} onClick={() => onAdd(u.id)}><Plus className="size-3" /></Button>}
          </div>
          <UnitTree units={units} parentId={u.id} depth={depth + 1} onAdd={onAdd} />
        </li>
      ))}
    </ul>
  );
}

function NewEntityDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useT();
  const toast = useToast();
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [currency, setCurrency] = useState('');
  const [reg, setReg] = useState('');
  const ok = name.trim() && /^[A-Z]{2}$/.test(country) && /^[A-Z]{3}$/.test(currency);
  return (
    <FormDialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setName(''); setCountry(''); setCurrency(''); setReg(''); } }} title={t.company.newLegalEntity} submitLabel={t.common.create} canSubmit={Boolean(ok)}
      onSubmit={async () => {
        await api('POST', '/company-core/legal-entities', { body: { name: name.trim(), country, currency, ...(reg.trim() ? { registrationNo: reg.trim() } : {}) } });
        invalidate('structure'); toast(t.common.saved);
      }}>
      <TextField label={t.common.name} value={name} onChange={setName} required autoFocus maxLength={200} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t.common.country} value={country} onChange={(v) => setCountry(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2))} placeholder="FR" dir="ltr" hint="ISO 3166 (FR, IR, DE…)" required />
        <TextField label={t.common.currency} value={currency} onChange={(v) => setCurrency(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))} placeholder="EUR" dir="ltr" hint="ISO 4217 (EUR, IRR…)" required />
      </div>
      <TextField label={t.company.registrationNo} value={reg} onChange={setReg} optional dir="ltr" maxLength={60} />
    </FormDialog>
  );
}

function EditEntityDialog({ le, onClose }: { le: LegalEntity; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [name, setName] = useState(le.name);
  const [latin, setLatin] = useState(le.nameLatin ?? '');
  const [reg, setReg] = useState(le.registrationNo ?? '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${t.print.editEntity} — ${le.name}`} description={t.print.identityHelp} submitLabel={t.common.save} canSubmit={Boolean(name.trim())}
      onSubmit={async () => {
        await api('PUT', `/company-core/legal-entities/${le.id}`, { body: { name: name.trim(), nameLatin: latin.trim() || null, registrationNo: reg.trim() || null } });
        invalidate('structure', 'letterhead'); toast(t.common.saved);
      }}>
      <TextField label={t.common.name} value={name} onChange={setName} required autoFocus maxLength={200} />
      <TextField label={t.print.nameLatin} value={latin} onChange={setLatin} optional dir="ltr" maxLength={200} />
      <TextField label={t.company.registrationNo} value={reg} onChange={setReg} optional dir="ltr" maxLength={60} />
    </FormDialog>
  );
}

function NewUnitDialog({ init, entities, units, onClose }: { init: { legalEntityId: string; parentId: string | null }; entities: LegalEntity[]; units: OrgUnit[]; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [legalEntityId, setLe] = useState(init.legalEntityId);
  const [parentId, setParent] = useState(init.parentId ?? '');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const parents = units.filter((u) => u.legalEntityId === legalEntityId);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.company.newOrgUnit} submitLabel={t.common.create} canSubmit={Boolean(code && name.trim())}
      onSubmit={async () => {
        await api('POST', '/company-core/org-units', { body: { legalEntityId, parentId: parentId || null, code, name: name.trim() } });
        invalidate('structure'); toast(t.common.saved);
      }}>
      <SelectField label={t.company.legalEntity} value={legalEntityId} onChange={(v) => { setLe(v); setParent(''); }} options={entities.map((e) => ({ value: e.id, label: e.name }))} />
      <SelectField label={t.company.parentUnit} value={parentId} onChange={setParent} options={[{ value: '', label: t.company.topLevel }, ...parents.map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))]} />
      <div className="grid grid-cols-[140px_1fr] gap-3">
        <TextField label={t.common.code} value={code} onChange={(v) => setCode(v.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40))} required dir="ltr" autoFocus />
        <TextField label={t.common.name} value={name} onChange={setName} required maxLength={200} />
      </div>
    </FormDialog>
  );
}
