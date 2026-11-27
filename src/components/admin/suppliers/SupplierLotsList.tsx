import { useState, type ReactNode } from 'react';
import { RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import type { LotResponse, SupplierLotSort } from '../../../Interfaces/supplier';
import { useSupplierLots } from '../../../hooks/useSupplierQueries';
import { getApiErrorMessage } from '../../../services/supplierService';
import { Button, Card, ErrorNotice, Field, Input, Select } from '../../ui/shadcn';

const sortOptions: { value: SupplierLotSort; label: string }[] = [
  { value: 'fechaIngreso,desc', label: 'Más recientes primero' },
  { value: 'fechaIngreso,asc', label: 'Más antiguos primero' },
  { value: 'codigoLote,asc', label: 'Código: ascendente' },
  { value: 'codigoLote,desc', label: 'Código: descendente' },
  { value: 'costoTotalLote,asc', label: 'Costo total: menor a mayor' },
  { value: 'costoTotalLote,desc', label: 'Costo total: mayor a menor' },
  { value: 'saldoPendienteLote,asc', label: 'Saldo: menor a mayor' },
  { value: 'saldoPendienteLote,desc', label: 'Saldo: mayor a menor' },
];

export default function SupplierLotsList({ supplierId, renderLot }: {
  supplierId: string;
  renderLot: (lot: LotResponse, containersExpanded: boolean, toggleContainers: () => void) => ReactNode;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SupplierLotSort>('fechaIngreso,desc');
  const [page, setPage] = useState(0);
  const [expandedLotId, setExpandedLotId] = useState<string | null>(null);
  const size = 10;
  const { data, isPending, isFetching, isError, error, refetch } = useSupplierLots(supplierId, search, page, size, sort);
  const totalPages = Math.ceil((data?.total ?? 0) / size);
  const hasActiveFilters = search !== '' || sort !== 'fechaIngreso,desc';
  const hasPendingInput = searchInput !== search;

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setSort('fechaIngreso,desc');
    setPage(0);
  };

  return (
    <div className="hu-grid hu-gap-4">
      <Card className="hu-overflow-hidden">
        <form className="hu-grid hu-gap-4 hu-p-4 sm:hu-p-5" onSubmit={(event) => {
          event.preventDefault();
          const next = searchInput.trim();
          if (next === search && page === 0) void refetch();
          setSearch(next);
          setPage(0);
        }}>
          <div className="hu-grid hu-gap-4 md:hu-grid-cols-[minmax(0,1.6fr)_minmax(220px,1fr)]">
            <Field label="Buscar lotes" hint="Producto, nombre de presentación o SKU">
              <div className="hu-relative">
                <Search
                  className="hu-pointer-events-none hu-absolute hu-left-3 hu-top-1/2 hu--translate-y-1/2 hu-text-slate-400"
                  size={17}
                  aria-hidden="true"
                />
                <Input
                  className="hu-pl-10"
                  type="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Ej. Sativa, Bolsa o SAT-PREM-5G"
                />
              </div>
            </Field>
            <Field label="Orden de los lotes" hint="Selecciona el criterio de orden del listado.">
              <Select aria-label="Orden de los lotes" value={sort} onChange={(event) => {
                const option = sortOptions.find((item) => item.value === event.target.value);
                if (option) { setSort(option.value); setPage(0); }
              }}>
                {sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </Select>
            </Field>
          </div>
          <div className="hu-flex hu-flex-col hu-gap-2 sm:hu-flex-row sm:hu-items-center sm:hu-justify-between">
            <div className="hu-flex hu-min-h-9 hu-items-center">
              {hasPendingInput ? (
                <span className="hu-text-xs hu-font-medium hu-text-amber-700">Hay cambios pendientes por buscar.</span>
              ) : hasActiveFilters ? (
                <span className="hu-text-xs hu-font-medium hu-text-green-800">
                  Filtros aplicados{search ? `: “${search}”` : ''}.
                </span>
              ) : (
                <span className="hu-text-xs hu-text-slate-500">Mostrando todos los lotes, del más reciente al más antiguo.</span>
              )}
            </div>
            <div className="hu-flex hu-flex-col hu-gap-2 sm:hu-flex-row">
              {(hasActiveFilters || searchInput) && (
                <Button type="button" variant="ghost" disabled={isFetching} className="hu-w-full sm:hu-w-auto" onClick={clearFilters}>
                  <X size={16} aria-hidden="true" /> Limpiar filtros
                </Button>
              )}
              <Button type="button" variant="secondary" disabled={isFetching} className="hu-w-full sm:hu-w-auto" onClick={() => void refetch()}>
                <RefreshCw size={16} aria-hidden="true" /> Actualizar listado
              </Button>
              <Button type="submit" disabled={isFetching} className="hu-w-full sm:hu-w-auto">
                <Search size={16} aria-hidden="true" /> Buscar lotes
              </Button>
            </div>
          </div>
        </form>
      </Card>
      {isPending ? <p role="status" className="hu-text-sm hu-text-slate-600">Cargando lotes…</p>
        : isError ? <Card className="hu-grid hu-gap-3 hu-p-4">
          <ErrorNotice>{getApiErrorMessage(error)}</ErrorNotice>
          <Button type="button" variant="secondary" disabled={isFetching} onClick={() => void refetch()}>Reintentar listado</Button>
          {page > 0 && <Button type="button" variant="secondary" onClick={() => setPage(page - 1)}>Anterior</Button>}
        </Card> : data && <>
          <p role="status" className="hu-m-0 hu-text-sm hu-text-slate-600">{data.total} lotes encontrados{isFetching ? ' · Actualizando…' : ''}</p>
          {data.lots.length ? data.lots.map((lot) => <div key={lot.id}>
            {renderLot(
              lot,
              expandedLotId === lot.id,
              () => setExpandedLotId((current) => current === lot.id ? null : lot.id),
            )}
          </div>)
            : <Card className="hu-p-5"><p className="hu-m-0 hu-text-sm hu-text-slate-600">
              {data.total === 0 ? 'No se encontraron lotes para esta búsqueda.' : 'No hay lotes en esta página. Vuelve a la página anterior.'}
            </p></Card>}
          <nav aria-label="Paginación de lotes" className="hu-flex hu-flex-wrap hu-items-center hu-justify-between hu-gap-3">
            <Button type="button" variant="secondary" disabled={page === 0 || isFetching} onClick={() => setPage(page - 1)}>Anterior</Button>
            <span className="hu-text-sm hu-text-slate-600">Página {page + 1} de {Math.max(1, page + 1, totalPages)}</span>
            <Button type="button" variant="secondary" disabled={page + 1 >= totalPages || isFetching} onClick={() => setPage(page + 1)}>Siguiente</Button>
          </nav>
        </>}
    </div>
  );
}
