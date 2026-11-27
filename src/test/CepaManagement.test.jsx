import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import CepaManagementPage from '../components/admin/cepas/CepaManagementPage.tsx';
import { marketplaceService } from '../services/marketplaceService.ts';
import categoryService from '../services/categoryService.js';

vi.mock('../components/dashboard/HeaderComponent.jsx', () => ({ default: () => null }));
vi.mock('../components/dashboard/FooterComponent.jsx', () => ({ default: () => null }));
vi.mock('../components/admin/AdminNav.jsx', () => ({ default: () => null }));
vi.mock('../components/navigation/NavigationComponent.jsx', () => ({ default: (Component) => Component }));

const cepa = { id: 'strain', nombre: 'Tangerine', description: 'Aroma cítrico.', version: 3, categoryIds: [7], fotografia: null };

function renderAdmin() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    render(<QueryClientProvider client={client}><MemoryRouter><CepaManagementPage /></MemoryRouter></QueryClientProvider>);
    return invalidate;
}

beforeEach(() => {
    vi.spyOn(categoryService, 'getCategories').mockResolvedValue([
        { category_id: '7', name: 'Categoria A' }, { category_id: '8', name: 'Categoria B' },
    ]);
    vi.spyOn(marketplaceService, 'listCepas').mockResolvedValue({ cepas: [cepa], total: 1 });
    vi.spyOn(marketplaceService, 'createCepa').mockResolvedValue(cepa);
    vi.spyOn(marketplaceService, 'renameCepa').mockResolvedValue(cepa);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('strain category administration', () => {
    it('creates a strain with numeric shared category IDs', async () => {
        renderAdmin();
        await screen.findByLabelText('Nombre del producto');
        fireEvent.change(screen.getByLabelText(/Nuevo producto/), { target: { value: 'Nueva' } });
        fireEvent.change(screen.getAllByLabelText(/^Descripción/)[0], { target: { value: 'Descripción de la nueva variedad.' } });
        const createCategories = screen.getAllByLabelText('Categoría del producto')[0];
        fireEvent.change(createCategories, { target: { value: '8' } });
        fireEvent.click(screen.getByRole('button', { name: 'Crear producto' }));
        await waitFor(() => expect(marketplaceService.createCepa).toHaveBeenCalledWith('Nueva', [8], 'Descripción de la nueva variedad.'));
    });

    it('saves category changes with the existing ID/version and invalidates the catalog', async () => {
        const invalidate = renderAdmin();
        await screen.findByLabelText('Nombre del producto');
        const editCategories = screen.getAllByLabelText('Categoría del producto')[1];
        expect(editCategories).toHaveValue('7');
        fireEvent.change(editCategories, { target: { value: '8' } });
        fireEvent.change(screen.getByLabelText('Descripción del producto'), { target: { value: 'Nueva descripción.' } });
        fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
        await waitFor(() => expect(marketplaceService.renameCepa).toHaveBeenCalledWith(cepa, 'Tangerine', [8], 'Nueva descripción.'));
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ['cepas'] });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ['marketplace'] });
        expect(await screen.findByText('Producto actualizado.')).toBeInTheDocument();
    });

    it('sends an explicit empty list when removing all assignments', async () => {
        renderAdmin();
        await screen.findByLabelText('Nombre del producto');
        const editCategories = screen.getAllByLabelText('Categoría del producto')[1];
        fireEvent.change(editCategories, { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
        await waitFor(() => expect(marketplaceService.renameCepa).toHaveBeenCalledWith(cepa, 'Tangerine', [], 'Aroma cítrico.'));
    });

    it('reports category loading failure and prevents accidental assignment changes', async () => {
        categoryService.getCategories.mockRejectedValue(new Error('No se cargaron las categorias'));
        renderAdmin();
        expect(await screen.findByText('No se cargaron las categorias')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Reintentar categorías' })).toBeEnabled();
    });

    it('rejects IDs that would lose precision instead of submitting the wrong category', async () => {
        categoryService.getCategories.mockResolvedValue([{ category_id: '9007199254740993', name: 'ID fuera de rango' }]);
        renderAdmin();
        await screen.findByLabelText('Nombre del producto');
        fireEvent.change(screen.getByLabelText(/Nuevo producto/), { target: { value: 'Nueva' } });
        fireEvent.change(screen.getAllByLabelText('Categoría del producto')[0], { target: { value: '9007199254740993' } });
        fireEvent.click(screen.getByRole('button', { name: 'Crear producto' }));
        expect(await screen.findByText(/ID numérico válido/)).toBeInTheDocument();
        expect(marketplaceService.createCepa).not.toHaveBeenCalled();
    });
});
