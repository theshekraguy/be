import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { AdminTheme } from './screens';
import { createAdminRouter, createQueryClient } from './router';

const queryClient = createQueryClient();
const router = createAdminRouter();

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Admin root element is missing.');
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AdminTheme>
        <RouterProvider router={router} />
      </AdminTheme>
    </QueryClientProvider>
  </StrictMode>,
);
