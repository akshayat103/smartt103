export type RoleName =
  | "super_admin"
  | "troop_admin"
  | "scoutmaster"
  | "quartermaster"
  | "committee_member"
  | "scout_leader"
  | "parent"
  | "scout"
  | "freshman";

export type UserStatus = "pending" | "active" | "suspended";

export type EquipmentCondition =
  | "new"
  | "good"
  | "fair"
  | "needs_repair"
  | "damaged"
  | "retired";

export type UnitStatus =
  | "available"
  | "reserved"
  | "checked_out"
  | "maintenance"
  | "retired"
  | "lost";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  status: UserStatus;
  roles: RoleName[];
  real_roles?: RoleName[];
  view_as_role?: RoleName | null;
  dashboard_preferences: Record<string, unknown>;
  notification_preferences: {
    in_app: boolean;
    email: boolean;
    whatsapp: boolean;
  };
  created_at: string;
}

export interface InventoryCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parent_id: string | null;
  is_custom: boolean;
  sort_order: number;
}

export interface InventoryItem {
  id: string;
  name: string;
  description: string | null;
  category_id: string | null;
  brand: string | null;
  model: string | null;
  tracking_mode: "quantity" | "individual";
  quantity_owned: number;
  available_quantity: number;
  condition: EquipmentCondition;
  serial_number: string | null;
  purchase_date: string | null;
  purchase_price: number | null;
  vendor: string | null;
  warranty_info: string | null;
  storage_location: string | null;
  photo_urls: string[];
  receipt_urls: string[];
  owner_type: "troop" | "individual";
  owner_name: string | null;
  notes: string | null;
  last_inspected_at: string | null;
  created_at: string;
  category?: InventoryCategory | null;
  units?: InventoryItemUnit[];
}

export interface InventoryItemUnit {
  id: string;
  item_id: string;
  unit_label: string;
  serial_number: string | null;
  condition: EquipmentCondition;
  status: UnitStatus;
  storage_location: string | null;
  notes: string | null;
  last_inspected_at: string | null;
}

export interface Citation {
  document_id: string;
  title: string;
  url: string | null;
  source_type: string;
  similarity: number;
}
