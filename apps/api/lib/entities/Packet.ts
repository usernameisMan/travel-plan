import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from "typeorm";

@Entity("packet")
export class Packet {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: "text", nullable: true })
  name: string;

  @Column({ name: "user_id", type: "text", nullable: true })
  userId: string;

  @Column({ name: "is_public", type: "boolean", nullable: true, default: false })
  isPublic: boolean;

  @Column({ name: "cover_img_url", type: "text", nullable: true })
  coverImgUrl: string;

  @Column({ type: "text", nullable: true })
  description: string;

  @Column({ type: "decimal", precision: 10, scale: 2, nullable: true })
  cost: string;

  @Column({ name: "currency_code", type: "text", nullable: true, default: "USD" })
  currencyCode: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp" })
  updatedAt: Date;

  // Sharing fields
  @Column({ name: "share_code", type: "text", nullable: true, unique: true })
  shareCode: string | null;

  @Column({ name: "share_type", type: "text", nullable: true, default: "private" })
  shareType: string; // 'private', 'free', 'code_gated'

  @Column({ name: "share_enabled_at", type: "timestamp", nullable: true })
  shareEnabledAt: Date | null;

  @Column({ name: "share_views", type: "integer", nullable: true, default: 0 })
  shareViews: number;

  // Last time the route went out as free or code-gated; null = never (no cooldown)
  @Column({ name: "share_mode_changed_at", type: "timestamp", nullable: true })
  shareModeChangedAt: Date | null;

  // Set when an admin forcibly takes the route down; only an admin can clear it.
  // The reason and the admin are kept in raw-SQL columns so they never reach the creator.
  @Column({ name: "admin_disabled_at", type: "timestamptz", nullable: true })
  adminDisabledAt: Date | null;

  // Relationship - using string reference to avoid circular dependency
  @OneToMany("ItineraryDay", "packet")
  itineraryDays: any[];

  @OneToMany("Marker", "packet")
  markers: any[];

  @OneToMany("PacketFavorites", "packet")
  favorites: any[];

  @OneToMany("PacketShareAccess", "packet")
  shareAccess: any[];
} 