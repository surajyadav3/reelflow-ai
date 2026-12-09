
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "created_at": string,"event": string,"id": number,"level": Database["public"]['Enums']["activity_level"],"message": string,"metadata": NonNullable<Json>,"publication_id": string | null,"reel_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event": string,"id"?: never,"level"?: Database["public"]['Enums']["activity_level"],"message": string,"metadata"?: NonNullable<Json>,"publication_id"?: string | null,"reel_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event"?: string,"id"?: never,"level"?: Database["public"]['Enums']["activity_level"],"message"?: string,"metadata"?: NonNullable<Json>,"publication_id"?: string | null,"reel_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_log_publication_id_fkey"
      columns: ["publication_id"]
isOneToOne: false
      referencedRelation: "publications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activity_log_reel_id_fkey"
      columns: ["reel_id"]
isOneToOne: false
      referencedRelation: "reels"
      referencedColumns: ["id"]
    }
                  ]
                },"analytics_snapshots": {
                  Row: {
                    "comments": number | null,"id": number,"likes": number | null,"publication_id": string,"raw": Json | null,"reach": number | null,"recorded_at": string,"saves": number | null,"shares": number | null,"views": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "comments"?: number | null,"id"?: never,"likes"?: number | null,"publication_id": string,"raw"?: Json | null,"reach"?: number | null,"recorded_at"?: string,"saves"?: number | null,"shares"?: number | null,"views"?: number | null
                  }
                  Update: {
                    "comments"?: number | null,"id"?: never,"likes"?: number | null,"publication_id"?: string,"raw"?: Json | null,"reach"?: number | null,"recorded_at"?: string,"saves"?: number | null,"shares"?: number | null,"views"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "analytics_snapshots_publication_id_fkey"
      columns: ["publication_id"]
isOneToOne: false
      referencedRelation: "publications"
      referencedColumns: ["id"]
    }
                  ]
                },"app_settings": {
                  Row: {
                    "best_time_posting": boolean,"caption_guidelines": string,"caption_template": string,"default_hashtags": (string)[],"default_platforms": (Database["public"]['Enums']["platform"])[],"id": boolean,"last_tick_at": string | null,"match_confidence_threshold": number,"post_spacing_minutes": number,"publishing_paused": boolean,"require_approval": boolean,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "best_time_posting"?: boolean,"caption_guidelines"?: string,"caption_template"?: string,"default_hashtags"?: (string)[],"default_platforms"?: (Database["public"]['Enums']["platform"])[],"id"?: boolean,"last_tick_at"?: string | null,"match_confidence_threshold"?: number,"post_spacing_minutes"?: number,"publishing_paused"?: boolean,"require_approval"?: boolean,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "best_time_posting"?: boolean,"caption_guidelines"?: string,"caption_template"?: string,"default_hashtags"?: (string)[],"default_platforms"?: (Database["public"]['Enums']["platform"])[],"id"?: boolean,"last_tick_at"?: string | null,"match_confidence_threshold"?: number,"post_spacing_minutes"?: number,"publishing_paused"?: boolean,"require_approval"?: boolean,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"collection_reels": {
                  Row: {
                    "added_at": string,"collection_id": string,"reel_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"collection_id": string,"reel_id": string
                  }
                  Update: {
                    "added_at"?: string,"collection_id"?: string,"reel_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "collection_reels_collection_id_fkey"
      columns: ["collection_id"]
isOneToOne: false
      referencedRelation: "collections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "collection_reels_reel_id_fkey"
      columns: ["reel_id"]
isOneToOne: false
      referencedRelation: "reels"
      referencedColumns: ["id"]
    }
                  ]
                },"collections": {
                  Row: {
                    "color": string,"created_at": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"generated_content": {
                  Row: {
                    "cover_offset_ms": number | null,"created_at": string,"cta": string | null,"facebook_caption": string | null,"hashtags": (string)[],"hook": string | null,"id": string,"instagram_caption": string | null,"is_product": boolean | null,"is_selected": boolean,"model": string | null,"product_url": string | null,"reel_id": string,"summary": string | null,"tone": string | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cover_offset_ms"?: number | null,"created_at"?: string,"cta"?: string | null,"facebook_caption"?: string | null,"hashtags"?: (string)[],"hook"?: string | null,"id"?: string,"instagram_caption"?: string | null,"is_product"?: boolean | null,"is_selected"?: boolean,"model"?: string | null,"product_url"?: string | null,"reel_id": string,"summary"?: string | null,"tone"?: string | null,"version": number
                  }
                  Update: {
                    "cover_offset_ms"?: number | null,"created_at"?: string,"cta"?: string | null,"facebook_caption"?: string | null,"hashtags"?: (string)[],"hook"?: string | null,"id"?: string,"instagram_caption"?: string | null,"is_product"?: boolean | null,"is_selected"?: boolean,"model"?: string | null,"product_url"?: string | null,"reel_id"?: string,"summary"?: string | null,"tone"?: string | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "generated_content_reel_id_fkey"
      columns: ["reel_id"]
isOneToOne: false
      referencedRelation: "reels"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_connections": {
                  Row: {
                    "account_email": string | null,"connected_by": string | null,"connection_status": Database["public"]['Enums']["connection_status"],"created_at": string,"encrypted_refresh_token": string | null,"id": string,"last_error": string | null,"last_synced_at": string | null,"provider": string,"scopes": (string)[],"settings": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_email"?: string | null,"connected_by"?: string | null,"connection_status"?: Database["public"]['Enums']["connection_status"],"created_at"?: string,"encrypted_refresh_token"?: string | null,"id"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"provider": string,"scopes"?: (string)[],"settings"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "account_email"?: string | null,"connected_by"?: string | null,"connection_status"?: Database["public"]['Enums']["connection_status"],"created_at"?: string,"encrypted_refresh_token"?: string | null,"id"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"provider"?: string,"scopes"?: (string)[],"settings"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_connections_connected_by_fkey"
      columns: ["connected_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "attempts": number,"completed_at": string | null,"created_at": string,"dedupe_key": string | null,"id": number,"last_error": string | null,"locked_at": string | null,"max_attempts": number,"payload": NonNullable<Json>,"priority": number,"run_at": string,"status": Database["public"]['Enums']["job_status"],"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"dedupe_key"?: string | null,"id"?: never,"last_error"?: string | null,"locked_at"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"priority"?: number,"run_at"?: string,"status"?: Database["public"]['Enums']["job_status"],"type": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"dedupe_key"?: string | null,"id"?: never,"last_error"?: string | null,"locked_at"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"priority"?: number,"run_at"?: string,"status"?: Database["public"]['Enums']["job_status"],"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"oauth_states": {
                  Row: {
                    "code_verifier": string | null,"created_at": string,"expires_at": string,"provider": string,"redirect_to": string | null,"state_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_verifier"?: string | null,"created_at"?: string,"expires_at"?: string,"provider": string,"redirect_to"?: string | null,"state_hash": string,"user_id": string
                  }
                  Update: {
                    "code_verifier"?: string | null,"created_at"?: string,"expires_at"?: string,"provider"?: string,"redirect_to"?: string | null,"state_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "oauth_states_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"product_candidates": {
                  Row: {
                    "created_at": string,"id": string,"product_id": string,"reason": string | null,"reel_id": string,"score": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"product_id": string,"reason"?: string | null,"reel_id": string,"score": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"product_id"?: string,"reason"?: string | null,"reel_id"?: string,"score"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_candidates_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_candidates_reel_id_fkey"
      columns: ["reel_id"]
isOneToOne: false
      referencedRelation: "reels"
      referencedColumns: ["id"]
    }
                  ]
                },"product_websites": {
                  Row: {
                    "base_url": string,"created_at": string,"extraction_config": NonNullable<Json>,"extraction_method": Database["public"]['Enums']["extraction_method"],"id": string,"is_active": boolean,"last_checked_at": string | null,"last_error": string | null,"last_success_at": string | null,"name": string,"product_count": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_url": string,"created_at"?: string,"extraction_config"?: NonNullable<Json>,"extraction_method"?: Database["public"]['Enums']["extraction_method"],"id"?: string,"is_active"?: boolean,"last_checked_at"?: string | null,"last_error"?: string | null,"last_success_at"?: string | null,"name": string,"product_count"?: number,"updated_at"?: string
                  }
                  Update: {
                    "base_url"?: string,"created_at"?: string,"extraction_config"?: NonNullable<Json>,"extraction_method"?: Database["public"]['Enums']["extraction_method"],"id"?: string,"is_active"?: boolean,"last_checked_at"?: string | null,"last_error"?: string | null,"last_success_at"?: string | null,"name"?: string,"product_count"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"products": {
                  Row: {
                    "available": boolean | null,"brand": string | null,"category": string | null,"created_at": string,"currency": string | null,"description": string | null,"external_id": string | null,"extracted_at": string,"id": string,"image_url": string | null,"price": number | null,"product_name": string,"product_url": string,"removed_at": string | null,"updated_at": string,"website_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "available"?: boolean | null,"brand"?: string | null,"category"?: string | null,"created_at"?: string,"currency"?: string | null,"description"?: string | null,"external_id"?: string | null,"extracted_at"?: string,"id"?: string,"image_url"?: string | null,"price"?: number | null,"product_name": string,"product_url": string,"removed_at"?: string | null,"updated_at"?: string,"website_id": string
                  }
                  Update: {
                    "available"?: boolean | null,"brand"?: string | null,"category"?: string | null,"created_at"?: string,"currency"?: string | null,"description"?: string | null,"external_id"?: string | null,"extracted_at"?: string,"id"?: string,"image_url"?: string | null,"price"?: number | null,"product_name"?: string,"product_url"?: string,"removed_at"?: string | null,"updated_at"?: string,"website_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_website_id_fkey"
      columns: ["website_id"]
isOneToOne: false
      referencedRelation: "product_websites"
      referencedColumns: ["id"]
    }
                  ]
                },"publications": {
                  Row: {
                    "attempts": number,"caption": string | null,"created_at": string,"created_by": string | null,"id": string,"insights_refreshed_at": string | null,"last_error": string | null,"max_attempts": number,"media_id": string | null,"next_attempt_at": string | null,"permalink": string | null,"platform": Database["public"]['Enums']["platform"],"published_at": string | null,"reel_id": string,"remote_container_id": string | null,"scheduled_at": string | null,"social_account_id": string,"status": Database["public"]['Enums']["publication_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"caption"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"insights_refreshed_at"?: string | null,"last_error"?: string | null,"max_attempts"?: number,"media_id"?: string | null,"next_attempt_at"?: string | null,"permalink"?: string | null,"platform": Database["public"]['Enums']["platform"],"published_at"?: string | null,"reel_id": string,"remote_container_id"?: string | null,"scheduled_at"?: string | null,"social_account_id": string,"status"?: Database["public"]['Enums']["publication_status"],"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"caption"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"insights_refreshed_at"?: string | null,"last_error"?: string | null,"max_attempts"?: number,"media_id"?: string | null,"next_attempt_at"?: string | null,"permalink"?: string | null,"platform"?: Database["public"]['Enums']["platform"],"published_at"?: string | null,"reel_id"?: string,"remote_container_id"?: string | null,"scheduled_at"?: string | null,"social_account_id"?: string,"status"?: Database["public"]['Enums']["publication_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "publications_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "publications_reel_id_fkey"
      columns: ["reel_id"]
isOneToOne: false
      referencedRelation: "reels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "publications_social_account_id_platform_fkey"
      columns: ["social_account_id","platform"]
isOneToOne: false
      referencedRelation: "social_accounts"
      referencedColumns: ["id","platform"]
    }
                  ]
                },"reels": {
                  Row: {
                    "ai_identification": Json | null,"created_at": string,"drive_created_at": string | null,"drive_file_id": string,"drive_removed_at": string | null,"duration_ms": number | null,"file_name": string,"height": number | null,"id": string,"manual_product_name": string | null,"media_kind": string,"mime_type": string,"notes": string | null,"product_confidence": number | null,"product_id": string | null,"product_source": Database["public"]['Enums']["product_source"] | null,"size_bytes": number | null,"status": Database["public"]['Enums']["reel_status"],"status_detail": string | null,"tags": (string)[],"updated_at": string,"validation": Json | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_identification"?: Json | null,"created_at"?: string,"drive_created_at"?: string | null,"drive_file_id": string,"drive_removed_at"?: string | null,"duration_ms"?: number | null,"file_name": string,"height"?: number | null,"id"?: string,"manual_product_name"?: string | null,"media_kind"?: string,"mime_type": string,"notes"?: string | null,"product_confidence"?: number | null,"product_id"?: string | null,"product_source"?: Database["public"]['Enums']["product_source"] | null,"size_bytes"?: number | null,"status"?: Database["public"]['Enums']["reel_status"],"status_detail"?: string | null,"tags"?: (string)[],"updated_at"?: string,"validation"?: Json | null,"width"?: number | null
                  }
                  Update: {
                    "ai_identification"?: Json | null,"created_at"?: string,"drive_created_at"?: string | null,"drive_file_id"?: string,"drive_removed_at"?: string | null,"duration_ms"?: number | null,"file_name"?: string,"height"?: number | null,"id"?: string,"manual_product_name"?: string | null,"media_kind"?: string,"mime_type"?: string,"notes"?: string | null,"product_confidence"?: number | null,"product_id"?: string | null,"product_source"?: Database["public"]['Enums']["product_source"] | null,"size_bytes"?: number | null,"status"?: Database["public"]['Enums']["reel_status"],"status_detail"?: string | null,"tags"?: (string)[],"updated_at"?: string,"validation"?: Json | null,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reels_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"social_accounts": {
                  Row: {
                    "account_id": string,"account_name": string,"audience_hours": Json | null,"audience_updated_at": string | null,"connected_by": string | null,"connection_status": Database["public"]['Enums']["connection_status"],"created_at": string,"encrypted_access_token": string | null,"id": string,"last_error": string | null,"linked_page_id": string | null,"platform": Database["public"]['Enums']["platform"],"profile_picture_url": string | null,"publishing_enabled": boolean,"scopes": (string)[],"token_expires_at": string | null,"updated_at": string,"username": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"account_name": string,"audience_hours"?: Json | null,"audience_updated_at"?: string | null,"connected_by"?: string | null,"connection_status"?: Database["public"]['Enums']["connection_status"],"created_at"?: string,"encrypted_access_token"?: string | null,"id"?: string,"last_error"?: string | null,"linked_page_id"?: string | null,"platform": Database["public"]['Enums']["platform"],"profile_picture_url"?: string | null,"publishing_enabled"?: boolean,"scopes"?: (string)[],"token_expires_at"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"account_name"?: string,"audience_hours"?: Json | null,"audience_updated_at"?: string | null,"connected_by"?: string | null,"connection_status"?: Database["public"]['Enums']["connection_status"],"created_at"?: string,"encrypted_access_token"?: string | null,"id"?: string,"last_error"?: string | null,"linked_page_id"?: string | null,"platform"?: Database["public"]['Enums']["platform"],"profile_picture_url"?: string | null,"publishing_enabled"?: boolean,"scopes"?: (string)[],"token_expires_at"?: string | null,"updated_at"?: string,"username"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "social_accounts_connected_by_fkey"
      columns: ["connected_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"users": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"is_admin": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id": string,"is_admin"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"is_admin"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "publication_metrics": {
                  Row: {
                    "comments": number | null,"likes": number | null,"publication_id": string,"reach": number | null,"recorded_at": string,"saves": number | null,"shares": number | null,"views": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "analytics_snapshots_publication_id_fkey"
      columns: ["publication_id"]
isOneToOne: false
      referencedRelation: "publications"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "claim_jobs":
{ Args: { "p_limit"?: number,"p_lock_timeout"?: string }; Returns: {
              "attempts": number,
"completed_at": string | null,
"created_at": string,
"dedupe_key": string | null,
"id": number,
"last_error": string | null,
"locked_at": string | null,
"max_attempts": number,
"payload": NonNullable<Json>,
"priority": number,
"run_at": string,
"status": Database["public"]['Enums']["job_status"],
"type": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"complete_job":
{ Args: { "p_id": number }; Returns: boolean
                           },
"defer_job":
{ Args: { "p_delay_seconds": number,"p_id": number,"p_note"?: string }; Returns: boolean
                           },
"enqueue_job":
{ Args: { "p_dedupe_key"?: string,"p_max_attempts"?: number,"p_payload"?: Json,"p_priority"?: number,"p_run_at"?: string,"p_type": string }; Returns: number
                           },
"fail_job":
{ Args: { "p_error": string,"p_id": number,"p_retry"?: boolean }; Returns: Database["public"]['Enums']["job_status"]
                           },
"get_overview_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"match_products":
{ Args: { "p_limit"?: number,"p_query": string }; Returns: {
              "currency": string,"id": string,"image_url": string,"price": number,"product_name": string,"product_url": string,"score": number,"website_name": string
            }[]
                           },
"run_maintenance":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"trigger_job_runner":
{ Args: Record<PropertyKey, never>; Returns: number
                           }
          }
          Enums: {
            "activity_level": "info"|"success"|"warning"|"error","connection_status": "connected"|"expired"|"revoked"|"error","extraction_method": "auto"|"shopify"|"woocommerce"|"json_ld"|"sitemap"|"css_selectors","job_status": "queued"|"running"|"completed"|"failed","platform": "instagram"|"facebook","product_source": "filename"|"ai"|"manual","publication_status": "draft"|"scheduled"|"publishing"|"published"|"failed"|"cancelled","reel_status": "uploaded"|"processing"|"product_identified"|"content_generated"|"awaiting_approval"|"scheduled"|"publishing"|"published"|"failed"|"rejected"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "activity_level": ["info", "success", "warning", "error"],"connection_status": ["connected", "expired", "revoked", "error"],"extraction_method": ["auto", "shopify", "woocommerce", "json_ld", "sitemap", "css_selectors"],"job_status": ["queued", "running", "completed", "failed"],"platform": ["instagram", "facebook"],"product_source": ["filename", "ai", "manual"],"publication_status": ["draft", "scheduled", "publishing", "published", "failed", "cancelled"],"reel_status": ["uploaded", "processing", "product_identified", "content_generated", "awaiting_approval", "scheduled", "publishing", "published", "failed", "rejected"]
          }
        }
} as const
