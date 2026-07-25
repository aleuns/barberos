import type { CustomerUpdateInput } from '@barberos/api-client';
import { mobileApi } from './mobileApi';

export function fetchCustomers(search = '') {
  return mobileApi.customersClient.search(search.trim() ? { search: search.trim() } : {});
}

export function fetchCustomerDetail(customerId: string) {
  return mobileApi.customersClient.getById(customerId);
}

export function updateCustomer(customerId: string, input: CustomerUpdateInput) {
  return mobileApi.customersClient.update(customerId, input);
}
