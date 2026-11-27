export interface League {
  id?: string;
  name: string;
  country?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  description?: string;
  logoUrl?: string;
  ownerId?: string;
  visibility?: 'PUBLIC' | 'PRIVATE';
  watched?: boolean;
  owner?: boolean;
  member?: boolean;
  editor?: boolean;
  canManage?: boolean;
  canDelete?: boolean;
  createdAt?: string;
}
