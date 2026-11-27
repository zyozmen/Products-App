import type { ContainerCreateRequest } from '../Interfaces/supplier';

type ContainerCostInput = Pick<
  ContainerCreateRequest,
  'capacidadUnidadesBase' | 'costoBasePorUnidad'
> & {
  modoCosto?: 'unidad' | 'contenedor';
  costoContenedor?: number;
};

function toScaledInteger(value: number, decimalPlaces: number): bigint {
  if (!Number.isFinite(value) || value < 0) return 0n;
  const [whole, fraction = ''] = value.toFixed(decimalPlaces).split('.');
  const scale = 10n ** BigInt(decimalPlaces);
  return BigInt(whole) * scale + BigInt(fraction);
}

export function calculateContainerSubtotalCents(container: ContainerCostInput): bigint {
  if (container.modoCosto === 'contenedor') {
    return toScaledInteger(container.costoContenedor ?? 0, 2);
  }

  const capacityMilliUnits = toScaledInteger(container.capacidadUnidadesBase, 3);
  const costCents = toScaledInteger(container.costoBasePorUnidad, 2);
  return (capacityMilliUnits * costCents + 500n) / 1_000n;
}

export function calculateLotTotalCents(containers: readonly ContainerCostInput[]): bigint {
  return containers.reduce((total, container) => total + calculateContainerSubtotalCents(container), 0n);
}

export function centsToAmount(cents: bigint): number {
  return Number(cents) / 100;
}

export function calculateUnitCost(containerCost: number, capacity: number): number {
  if (!Number.isFinite(containerCost) || containerCost < 0 ||
      !Number.isFinite(capacity) || capacity <= 0) return NaN;
  const capacityMilliUnits = toScaledInteger(capacity, 3);
  if (capacityMilliUnits === 0n) return NaN;
  const numerator = toScaledInteger(containerCost, 2) * 1_000n;
  return centsToAmount((numerator * 2n + capacityMilliUnits) / (capacityMilliUnits * 2n));
}
