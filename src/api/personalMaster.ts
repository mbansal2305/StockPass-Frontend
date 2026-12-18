import { apiClient } from './client';

export interface PersonalProperty {
  id: number | string;
  name: string;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  contact_name?: string | null;
  owner_name?: string | null;
  ownership?: string | number | null;
  location_url?: string | null;
  is_rent: boolean;
  is_electricity: boolean;
  is_land: boolean;
  property_area?: string | number | null;
  cost?: string | number | null;
  cost_unit?: string | null;
  status?: string | null;
  namantran_coll?: boolean;
  namantran_np?: boolean;
  property_tax_id?: string | null;
  ivrs?: string | null;
  notes?: string | null;
}

export interface PersonalFamilyMember {
  id: number | string;
  name: string;
  phone_number?: string | null;
}

export type PropertyManagementFilter = 'is_rent' | 'is_electricity' | 'is_land';

export interface PersonalMasterPage<T> {
  results: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function parseListResponse<T>(response: any): PersonalMasterPage<T> {
  const data = response?.data;
  if (response?.success !== true || !data || !Array.isArray(data.results)) {
    throw new Error('Invalid personal master list response');
  }

  return {
    results: data.results,
    page: typeof data.page === 'number' ? data.page : 1,
    pageSize: typeof data.page_size === 'number' ? data.page_size : 10,
    total: typeof data.total === 'number' ? data.total : data.results.length,
    totalPages: typeof data.total_pages === 'number' ? data.total_pages : 1
  };
}

function parseItemResponse<T>(response: any): T {
  if (response?.success !== true || !response.data) {
    throw new Error('Invalid personal master response');
  }
  return response.data as T;
}

export const personalMasterApi = {
  async getProperty(id: PersonalProperty['id']): Promise<PersonalProperty> {
    const response = await apiClient.get<any>(
      `/personal-master/property/get/?id=${encodeURIComponent(String(id))}`
    );
    return parseItemResponse<PersonalProperty>(response);
  },

  async listProperties(
    search = '',
    page = 1,
    pageSize = 10,
    managementFilter?: PropertyManagementFilter
  ): Promise<PersonalMasterPage<PersonalProperty>> {
    const response = await apiClient.post<any>('/personal-master/property/lst/', {
      ...(search.trim() ? { search: search.trim() } : {}),
      page,
      page_size: pageSize,
      ...(managementFilter ? { [managementFilter]: true } : {})
    });
    return parseListResponse<PersonalProperty>(response);
  },

  async addProperty(property: Omit<PersonalProperty, 'id'>): Promise<PersonalProperty> {
    return parseItemResponse<PersonalProperty>(
      await apiClient.post<any>('/personal-master/property/add/', property)
    );
  },

  async updateProperty(id: PersonalProperty['id'], property: Partial<Omit<PersonalProperty, 'id'>>): Promise<PersonalProperty> {
    return parseItemResponse<PersonalProperty>(
      await apiClient.patch<any>('/personal-master/property/upd/', { id, ...property })
    );
  },

  async deleteProperty(id: PersonalProperty['id']): Promise<void> {
    const response = await apiClient.delete<any>('/personal-master/property/del/', {
      body: JSON.stringify({ id })
    });
    if (response?.success !== true) throw new Error('Property could not be deleted');
  },

  async getFamilyMember(id: PersonalFamilyMember['id']): Promise<PersonalFamilyMember> {
    const response = await apiClient.get<any>(
      `/personal-master/member/get/?id=${encodeURIComponent(String(id))}`
    );
    return parseItemResponse<PersonalFamilyMember>(response);
  },

  async listFamilyMembers(search = '', page = 1, pageSize = 10): Promise<PersonalMasterPage<PersonalFamilyMember>> {
    const response = await apiClient.post<any>('/personal-master/member/lst/', {
      ...(search.trim() ? { search: search.trim() } : {}),
      page,
      page_size: pageSize
    });
    return parseListResponse<PersonalFamilyMember>(response);
  },

  async addFamilyMember(member: Omit<PersonalFamilyMember, 'id'>): Promise<PersonalFamilyMember> {
    return parseItemResponse<PersonalFamilyMember>(
      await apiClient.post<any>('/personal-master/member/add/', member)
    );
  },

  async updateFamilyMember(id: PersonalFamilyMember['id'], member: Partial<Omit<PersonalFamilyMember, 'id'>>): Promise<PersonalFamilyMember> {
    return parseItemResponse<PersonalFamilyMember>(
      await apiClient.patch<any>('/personal-master/member/upd/', { id, ...member })
    );
  },

  async deleteFamilyMember(id: PersonalFamilyMember['id']): Promise<void> {
    const response = await apiClient.delete<any>('/personal-master/member/del/', {
      body: JSON.stringify({ id })
    });
    if (response?.success !== true) throw new Error('Family member could not be deleted');
  }
};
