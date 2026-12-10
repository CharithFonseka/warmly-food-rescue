// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import worker from '../../api/src/index.js';
import { createTestDb } from '../../api/tests/helpers.js';
import App from './App.jsx';

let database;
let sessionCookie;

beforeEach(() => {
  database = createTestDb(resolve(process.cwd(), '../api/migrations'));
  sessionCookie = '';
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('fetch', async (path, options = {}) => {
    const headers = new Headers(options.headers ?? {});
    if (sessionCookie) headers.set('cookie', sessionCookie);
    const request = new Request(`http://localhost:8787${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body
    });
    const response = await worker.fetch(request, { DB: database, APP_MODE: 'demo' });
    const cookie = response.headers.get('set-cookie');
    if (cookie) sessionCookie = cookie.split(';')[0];
    return response;
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  database?.sqlite.close();
});

async function role(key) {
  fireEvent.change(screen.getByLabelText('View as'), { target: { value: key } });
}

async function clickReady(name) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
}

test('judge can complete the donor, anchor, volunteer, and receipt screens against the API', async () => {
  render(<App />);
  const donor = await screen.findByText('Dilan');
  fireEvent.click(donor.closest('button'));
  const confirm = await screen.findByLabelText('I checked the food, menu, portions, and handling details.');
  fireEvent.click(confirm);
  fireEvent.click(screen.getByRole('button', { name: 'Start the safe window' }));
  await screen.findByText('Sarana has a time-limited offer. Switch roles to see its decision.');

  await role('anchor');
  await clickReady('Accept for Sarana');
  await screen.findByText('Your capacity is reserved while Sachini and Ishara review the offer.');

  await role('volunteer');
  await clickReady('Take it with Ishara');
  await clickReady('Confirm I collected the trays');
  await screen.findByText('Your pickup is recorded. The donor confirmation is still needed.');

  await role('donor');
  await clickReady('Confirm I handed over the trays');
  await screen.findByText('The batch is on its way. Sarana must record receipt before the window closes.');

  await role('anchor');
  fireEvent.click(await screen.findByLabelText('Serve now'));
  await clickReady('Record receipt');
  await screen.findByText('All handover actions are recorded. Open the Safety Log to inspect the timeline.');
  fireEvent.click(screen.getByRole('button', { name: 'Safety Log' }));
  await screen.findByText('Received by Sarana');
  await waitFor(() => expect(database.sqlite.prepare('SELECT COUNT(*) AS total FROM listings WHERE status = ?').get('closed').total).toBe(1));
});

test('blocked donor draft stays editable and retries the same batch', async () => {
  render(<App />);
  const donor = await screen.findByText('Dilan');
  fireEvent.click(donor.closest('button'));
  fireEvent.click(await screen.findByLabelText('Food was previously served or exposed'));
  fireEvent.click(screen.getByLabelText('I checked the food, menu, portions, and handling details.'));
  await clickReady('Start the safe window');
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('Previously served food cannot be listed.');
  expect(database.sqlite.prepare('SELECT COUNT(*) AS total FROM listings').get().total).toBe(1);
  fireEvent.click(await screen.findByLabelText('Food was previously served or exposed'));
  fireEvent.click(screen.getByLabelText('I checked the food, menu, portions, and handling details.'));
  await clickReady('Save corrections and retry');
  await screen.findByText('Sarana has a time-limited offer. Switch roles to see its decision.');
  expect(database.sqlite.prepare('SELECT COUNT(*) AS total FROM listings').get().total).toBe(1);
});

test('volunteer safe stop records a reason and never shows a completed rescue', async () => {
  render(<App />);
  const donor = await screen.findByText('Dilan');
  fireEvent.click(donor.closest('button'));
  fireEvent.click(await screen.findByLabelText('I checked the food, menu, portions, and handling details.'));
  await clickReady('Start the safe window');
  await screen.findByText('Sarana has a time-limited offer. Switch roles to see its decision.');
  await role('anchor');
  await clickReady('Accept for Sarana');
  await role('volunteer');
  await clickReady('Take it with Ishara');
  await clickReady('Stop safely');
  fireEvent.change(screen.getByPlaceholderText('Example: seal broken at pickup'), { target: { value: 'Seal broken at pickup' } });
  await clickReady('Record safe stop');
  await screen.findByText('This rescue stopped. Do not continue the handover. Review the Safety Log.');
  expect(screen.getByText('Stopped for review')).toBeTruthy();
  expect(database.sqlite.prepare('SELECT status FROM listings').get().status).toBe('incident');
  const reason = database.sqlite.prepare("SELECT data_json FROM audit_events WHERE type = 'rescue.stopped'").get();
  expect(JSON.parse(reason.data_json).reason).toBe('Seal broken at pickup');
});
