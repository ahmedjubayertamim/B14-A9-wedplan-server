export const SERVICE_CATEGORIES = [
  "Photography & Videography",
  "Wedding Venues",
  "Decoration & Florist",
  "Catering Services",
  "Makeup & Styling",
  "Wedding Fashion",
] as const;

export const SERVICE_STATUSES = [
  "Pending",
  "Approved",
  "Rejected",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];
export type ServiceProviderType = "vendor" | "platform";

export interface ServiceEntity {
  vendorId: string;
  providerType?: ServiceProviderType;
  createdBy?: string;
  serviceName: string;
  shortDescription?: string;
  category: ServiceCategory;
  description: string;
  price: number;
  location: string;
  images: string[];
  status: ServiceStatus;
  isActive: boolean;
  isFeatured?: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VendorServiceCounterEntity {
  vendorId: string;
  activeServiceCount: number;
}
