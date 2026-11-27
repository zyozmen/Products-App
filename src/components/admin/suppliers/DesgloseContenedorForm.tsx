import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { ImagePlus, PackagePlus, Plus, Trash2 } from 'lucide-react';
import type { ContainerResponse, PresentationCreateRequest } from '../../../Interfaces/supplier';
import {
  createPresentacionesSchema,
  type PresentacionesFormInput,
  type PresentacionesFormValues,
} from '../../../schemas/presentaciones';
import { consumedCapacity, containerUsedCapacity, decimalText, decimalUnits, presentationCostCents } from '../../../utils/packagingCalculations';
import { presentationPhotoSrc, readPresentationPhoto } from '../../../utils/presentationPhoto';
import { useDesgloseContenedor } from '../../../hooks/useDesgloseContenedor';
import { getApiErrorMessage } from '../../../services/supplierService';
import { Badge, Button, ErrorNotice, Field, Input } from '../../ui/shadcn';
import CapacidadBar from './CapacidadBar';
import MargenNegativoModal from './MargenNegativoModal';

const emptyRow = () => ({
  sku: '', nombre: '', contenidoUnidad: '', unidadesCreadas: '', precioVenta: '', activoMarketplace: true,
});

export default function DesgloseContenedorForm({ loteId, codigoLote, contenedor }: {
  loteId: string;
  codigoLote?: string;
  contenedor: ContainerResponse;
}) {
  const lotCode = codigoLote?.trim() || loteId;
  const containerCode = contenedor.codigoContenedor?.trim() || contenedor.id;
  const mutation = useDesgloseContenedor(loteId, contenedor.id);
  const form = useForm<PresentacionesFormInput, unknown, PresentacionesFormValues>({
    resolver: zodResolver(createPresentacionesSchema(lotCode, containerCode)),
    defaultValues: { presentaciones: [emptyRow()] },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'presentaciones' });
  const rows = useWatch({ control: form.control, name: 'presentaciones' }) ?? [];
  const [confirmation, setConfirmation] = useState<PresentacionesFormValues | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const submitting = useRef(false);
  const baseCost = contenedor.precioBaseUnidad ?? contenedor.costoBasePorUnidad;
  const capacity = decimalUnits(contenedor.capacidadUnidadesBase);
  const previouslyUsed = containerUsedCapacity(contenedor);
  const canAdd = previouslyUsed < capacity;
  const used = previouslyUsed + (canAdd ? consumedCapacity(rows) : 0n);
  const exceeded = used > capacity;
  const locked = mutation.isPending || readingPhoto || confirmation !== null;

  const negativeRows = (values: PresentacionesFormValues) => values.presentaciones.filter((row) =>
    decimalUnits(row.precioVenta, 2) < presentationCostCents(row.contenidoUnidad, baseCost));

  async function publish(values: PresentacionesFormValues, confirmed: boolean) {
    if (submitting.current || exceeded || !canAdd) return;
    submitting.current = true;
    setConfirmation(null);
    setToast(null);
    const request: PresentationCreateRequest[] = values.presentaciones.map((row) => ({
      ...row,
      contenidoUnidad: row.contenidoUnidad,
      unidadesCreadas: Number(row.unidadesCreadas),
      precioVenta: row.precioVenta,
      confirmacionMargenNegativo: confirmed && decimalUnits(row.precioVenta, 2) < presentationCostCents(row.contenidoUnidad, baseCost),
    }));
    try {
      const lot = await mutation.mutateAsync(request);
      const savedContainer = lot.contenedores.find((item) => item.id === contenedor.id);
      const saved = savedContainer?.presentaciones?.filter((item) => request.some((row) => row.sku === item.sku));
      if (!saved || saved.length !== request.length) {
        throw new Error('El servidor respondió sin el detalle completo de las nuevas presentaciones. Consulta el lote para verificar el resultado.');
      }
      const published = saved.filter((item) => item.activoMarketplace).length;
      form.reset({ presentaciones: [emptyRow()] });
      setToast({ kind: 'success', message: `Desglose guardado. ${published} presentaciones publicadas en Marketplace; ${saved.length - published} inactivas. La deuda y los saldos no cambian.` });
    } catch (error) {
      const uncertain = !axios.isAxiosError(error) || !error.response || error.response.status >= 500;
      setToast({ kind: 'error', message: `${getApiErrorMessage(error)}${uncertain ? ' Verifica el lote antes de repetir: la operación podría haberse guardado.' : ''}` });
    } finally {
      submitting.current = false;
    }
  }

  const onSubmit = form.handleSubmit((values) => {
    if (exceeded || !canAdd) return;
    const existing = contenedor.presentaciones ?? [];
    let duplicates = false;
    values.presentaciones.forEach((row, index) => {
      if (existing.some((item) => item.sku === row.sku)) {
        form.setError(`presentaciones.${index}.sku`, { message: 'Este SKU ya existe en el contenedor.' });
        duplicates = true;
      }
    });
    if (duplicates) return;
    if (negativeRows(values).length) setConfirmation(values);
    else void publish(values, false);
  });

  async function loadPhoto(file: File, index: number) {
    setReadingPhoto(true);
    form.clearErrors(`presentaciones.${index}.fotografia`);
    try {
      form.setValue(`presentaciones.${index}.fotografia`, await readPresentationPhoto(file), { shouldValidate: true });
    } catch (error) {
      form.setError(`presentaciones.${index}.fotografia`, { message: getApiErrorMessage(error) });
      setToast({ kind: 'error', message: getApiErrorMessage(error) });
    } finally {
      setReadingPhoto(false);
    }
  }

  const photoError = fields.some((_, index) => Boolean(form.formState.errors.presentaciones?.[index]?.fotografia));
  return (
    <section className="hu-mt-4 hu-grid hu-gap-5 hu-rounded-2xl hu-border hu-border-green-200 hu-bg-green-50/30 hu-p-4 sm:hu-p-5" aria-label="Desglose de contenedor">
      <header className="hu-flex hu-items-start hu-gap-3">
        <span className="hu-flex hu-h-11 hu-w-11 hu-shrink-0 hu-items-center hu-justify-center hu-rounded-xl hu-bg-green-100 hu-text-green-800">
          <PackagePlus size={20} aria-hidden="true" />
        </span>
        <div className="hu-min-w-0">
          <h3 className="hu-m-0 hu-break-words hu-text-lg hu-font-bold">Desglose: {contenedor.codigoContenedor ?? contenedor.id}</h3>
          <p className="hu-mb-0 hu-mt-1 hu-text-sm hu-text-slate-700">{contenedor.tipoCepa} · {contenedor.capacidadUnidadesBase} {contenedor.unidadBase} · Costo base/unidad: ${baseCost} COP</p>
          <p className="hu-mb-0 hu-mt-2 hu-text-xs hu-leading-5 hu-text-slate-500">{canAdd
          ? 'Solo se agregan presentaciones nuevas. El stock vendido no libera capacidad. El mínimo sugerido es el costo sin margen, no una política comercial.'
          : 'Empaquetado completo. Puedes consultar las presentaciones existentes; el stock vendido no libera capacidad.'}</p>
        </div>
      </header>
      <CapacidadBar utilizada={used} capacidad={capacity} unidad={contenedor.unidadBase} />
      {toast && (
        <div role={toast.kind === 'error' ? 'alert' : 'status'}
          className={`hu-fixed hu-bottom-4 hu-right-4 hu-z-50 hu-max-w-lg hu-rounded-lg hu-border hu-p-4 hu-text-sm hu-shadow-xl ${toast.kind === 'error' ? 'hu-border-red-200 hu-bg-red-50 hu-text-red-800' : 'hu-border-green-200 hu-bg-green-50 hu-text-green-800'}`}>
          {toast.message}
          {toast.kind === 'success' && <Link to="/shop" className="hu-ml-2 hu-font-bold hu-text-green-800">Ir al Marketplace</Link>}
          <Button type="button" variant="ghost" onClick={() => setToast(null)} aria-label="Cerrar notificación">Cerrar</Button>
        </div>
      )}
      {Boolean(contenedor.presentaciones?.length) && (
        <details open={!canAdd}>
          <summary className="hu-cursor-pointer hu-text-sm hu-font-semibold">Presentaciones existentes (solo lectura)</summary>
          <ul className="hu-pl-5 hu-text-sm">
            {contenedor.presentaciones?.map((item) => (
              <li key={item.presentacionId}>{item.sku} · {item.nombre} · {item.unidadesCreadas} creadas · Stock: {item.stockDisponible} · <Badge tone={item.activoMarketplace ? 'green' : 'neutral'}>{item.activoMarketplace ? 'Publicado' : 'Inactivo'}</Badge>
                {contenedor.cepaId && item.activoMarketplace && <Link className="hu-ml-2 hu-text-green-800" to={`/producto/${encodeURIComponent(contenedor.cepaId)}/${encodeURIComponent(item.presentacionId)}`}>Ver en marketplace</Link>}
                {item.fotografia && <img src={presentationPhotoSrc(item.fotografia)} alt={item.nombre} className="hu-m-2 hu-h-16 hu-w-16 hu-object-cover" />}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!canAdd && !contenedor.presentaciones?.length && <p className="hu-m-0 hu-text-sm hu-text-slate-500">No se informó el detalle de las presentaciones.</p>}
      {canAdd && <form onSubmit={onSubmit} noValidate>
        <fieldset disabled={locked} className="hu-m-0 hu-grid hu-min-w-0 hu-gap-4 hu-border-0 hu-p-0">
          <div className="hu-grid hu-gap-4" aria-label="Nuevas presentaciones">
            {fields.map((field, index) => {
                const row = rows[index];
                const cost = presentationCostCents(row?.contenidoUnidad ?? '', baseCost);
                const price = decimalUnits(row?.precioVenta ?? '', 2);
                const negative = row?.precioVenta !== '' && price < cost;
                const errors = form.formState.errors.presentaciones?.[index];
                return (
                  <section key={field.id} aria-label={`Presentación ${index + 1}`}
                    className={`hu-rounded-2xl hu-border hu-bg-white hu-p-4 hu-shadow-sm ${negative ? 'hu-border-red-200' : 'hu-border-slate-200'}`}>
                    <div className="hu-mb-4 hu-flex hu-items-center hu-justify-between hu-gap-3 hu-border-b hu-border-slate-100 hu-pb-3">
                      <div>
                        <p className="hu-m-0 hu-text-sm hu-font-bold hu-text-slate-800">Presentación {index + 1}</p>
                        <p className="hu-m-0 hu-mt-1 hu-text-xs hu-text-slate-500">Define su contenido, precio e imagen.</p>
                      </div>
                      <Button type="button" variant="ghost" className="hu-p-2 hu-text-red-700" onClick={() => remove(index)} aria-label={`Eliminar presentación ${index + 1}`}>
                        <Trash2 size={17} aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="hu-grid hu-gap-4 lg:hu-grid-cols-2">
                      <div className="hu-grid hu-content-start hu-gap-3">
                        <Field
                          label={`Contenido ${index + 1} (${contenedor.unidadBase})`}
                          error={errors?.contenidoUnidad?.message}
                        >
                          <Input inputMode="decimal" {...form.register(`presentaciones.${index}.contenidoUnidad`)} />
                        </Field>
                        <p className="hu--mt-2 hu-text-xs hu-text-slate-500">El contenido será el nombre de la presentación.</p>
                        <Field label={`Paquetes `} error={errors?.unidadesCreadas?.message}>
                          <Input inputMode="numeric" {...form.register(`presentaciones.${index}.unidadesCreadas`)} />
                        </Field>
                      </div>
                      <div className="hu-grid hu-content-start hu-gap-3">
                        <div className="hu-rounded-xl hu-bg-green-50 hu-p-3">
                          <p className="hu-m-0 hu-text-xs hu-font-medium hu-text-green-800">Costo base calculado / mínimo sugerido</p>
                          <p className="hu-mb-0 hu-mt-1 hu-text-lg hu-font-bold hu-text-green-900">${decimalText(cost, 2)}</p>
                        </div>
                        <Field label={`Precio de venta `} error={errors?.precioVenta?.message}>
                          <Input inputMode="decimal" {...form.register(`presentaciones.${index}.precioVenta`)} />
                        </Field>
                        <div className="hu-flex hu-flex-wrap hu-items-center hu-justify-between hu-gap-2 hu-rounded-xl hu-bg-slate-50 hu-p-3">
                          <p className="hu-m-0 hu-text-sm hu-font-semibold">
                            Margen: ${decimalText(price - cost, 2)} {price > 0n ? `(${Number((price - cost) * 10000n / price) / 100}%)` : ''}
                          </p>
                          <span className="hu-text-xs hu-text-slate-500">{row?.unidadesCreadas || '0'} unidades</span>
                        </div>
                        {negative && <Badge tone="red">Precio menor al costo</Badge>}
                      </div>
                    </div>
                    <div className="hu-mt-4 hu-grid hu-items-start hu-gap-4 hu-border-t hu-border-slate-100 hu-pt-4 sm:hu-grid-cols-[minmax(0,1fr)_auto]">
                      <div className="hu-grid hu-gap-3">
                        <label className="hu-inline-flex hu-items-center hu-gap-2 hu-text-sm hu-font-medium hu-text-slate-700">
                          <input type="checkbox" {...form.register(`presentaciones.${index}.activoMarketplace`)} /> Activo en Marketplace
                        </label>
                        <Field label={`Fotografía `} error={errors?.fotografia?.message ?? errors?.fotografia?.filepart?.message}>
                          <Input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void loadPhoto(file, index);
                            event.target.value = '';
                          }} />
                        </Field>
                        {!row?.fotografia && errors?.fotografia && <Button type="button" variant="ghost" className="hu-w-fit" onClick={() => form.clearErrors(`presentaciones.${index}.fotografia`)}>Omitir imagen</Button>}
                      </div>
                      {row?.fotografia ? (
                        <div className="hu-flex hu-items-center hu-gap-3">
                          <img src={presentationPhotoSrc(row.fotografia)} alt={`Vista previa `} className="hu-h-20 hu-w-20 hu-rounded-xl hu-border hu-border-slate-200 hu-object-cover" />
                          <Button type="button" variant="ghost" className="hu-text-red-700" onClick={() => {
                            form.setValue(`presentaciones.${index}.fotografia`, undefined);
                            form.clearErrors(`presentaciones.${index}.fotografia`);
                          }}>Quitar imagen</Button>
                        </div>
                      ) : (
                        <div className="hu-flex hu-h-20 hu-w-20 hu-items-center hu-justify-center hu-rounded-xl hu-border hu-border-dashed hu-border-slate-300 hu-bg-slate-50 hu-text-slate-400">
                          <ImagePlus size={24} aria-hidden="true" />
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}
          </div>
          {(form.formState.errors.presentaciones?.message || form.formState.errors.presentaciones?.root?.message) && <ErrorNotice>{form.formState.errors.presentaciones.message ?? form.formState.errors.presentaciones.root?.message}</ErrorNotice>}
          <div className="hu-flex hu-flex-col hu-gap-3 hu-rounded-xl hu-border hu-border-slate-200 hu-bg-white hu-p-4 sm:hu-flex-row sm:hu-items-center sm:hu-justify-between">
            <div>
              <p className="hu-m-0 hu-text-sm hu-font-semibold hu-text-slate-800">Total unidades creadas</p>
              <p className="hu-m-0 hu-mt-1 hu-text-xl hu-font-bold hu-text-green-800">{rows.reduce((sum, row) => sum + (/^\d+$/.test(row.unidadesCreadas) ? BigInt(row.unidadesCreadas) : 0n), 0n).toString()}</p>
            </div>
            <div className="hu-flex hu-flex-col hu-gap-2 sm:hu-flex-row">
              <Button type="button" variant="secondary" className="hu-w-full sm:hu-w-auto" onClick={() => append(emptyRow())}>
                <Plus size={16} aria-hidden="true" /> Agregar presentación
              </Button>
              <Button type="submit" className="hu-w-full sm:hu-w-auto" disabled={exceeded || fields.length === 0 || Boolean(photoError)}>
              {mutation.isPending ? 'Guardando…' : readingPhoto ? 'Leyendo imagen…' : 'Guardar y Publicar'}
              </Button>
            </div>
          </div>
        </fieldset>
      </form>}
      {canAdd && confirmation && <MargenNegativoModal
        warnings={negativeRows(confirmation).map((row) => ({ sku: row.sku, precio: row.precioVenta, costo: decimalText(presentationCostCents(row.contenidoUnidad, baseCost), 2) }))}
        onCancel={() => setConfirmation(null)} onConfirm={() => void publish(confirmation, true)} />}
    </section>
  );
}
