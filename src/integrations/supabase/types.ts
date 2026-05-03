export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      api_usage_logs: {
        Row: {
          action_type: string
          created_at: string
          id: string
          metadata: Json | null
          status: string
          user_id: string
        }
        Insert: {
          action_type: string
          created_at?: string
          id?: string
          metadata?: Json | null
          status: string
          user_id: string
        }
        Update: {
          action_type?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      chain_aliases: {
        Row: {
          alias_normalized: string
          chain_name_normalized: string
          created_at: string
          id: string
        }
        Insert: {
          alias_normalized: string
          chain_name_normalized: string
          created_at?: string
          id?: string
        }
        Update: {
          alias_normalized?: string
          chain_name_normalized?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      chain_menu_items: {
        Row: {
          calories: number | null
          carbs_g: number | null
          category: string | null
          created_at: string
          fat_g: number | null
          fiber_g: number | null
          id: string
          item_name_display: string | null
          item_name_normalized: string
          protein_g: number | null
          raw: Json
          restaurant_name_normalized: string
          sodium_mg: number | null
          source: string
          source_year: number
          sugar_g: number | null
        }
        Insert: {
          calories?: number | null
          carbs_g?: number | null
          category?: string | null
          created_at?: string
          fat_g?: number | null
          fiber_g?: number | null
          id?: string
          item_name_display?: string | null
          item_name_normalized: string
          protein_g?: number | null
          raw: Json
          restaurant_name_normalized: string
          sodium_mg?: number | null
          source?: string
          source_year?: number
          sugar_g?: number | null
        }
        Update: {
          calories?: number | null
          carbs_g?: number | null
          category?: string | null
          created_at?: string
          fat_g?: number | null
          fiber_g?: number | null
          id?: string
          item_name_display?: string | null
          item_name_normalized?: string
          protein_g?: number | null
          raw?: Json
          restaurant_name_normalized?: string
          sodium_mg?: number | null
          source?: string
          source_year?: number
          sugar_g?: number | null
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          content: string
          context: Json | null
          conversation_id: string | null
          created_at: string
          id: string
          role: string
          user_id: string
        }
        Insert: {
          content: string
          context?: Json | null
          conversation_id?: string | null
          created_at?: string
          id?: string
          role: string
          user_id: string
        }
        Update: {
          content?: string
          context?: Json | null
          conversation_id?: string | null
          created_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          id: string
          restaurant_address: string | null
          restaurant_name: string | null
          restaurant_place_id: string | null
          saved_restaurant_id: string | null
          source: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          restaurant_address?: string | null
          restaurant_name?: string | null
          restaurant_place_id?: string | null
          saved_restaurant_id?: string | null
          source?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          restaurant_address?: string | null
          restaurant_name?: string | null
          restaurant_place_id?: string | null
          saved_restaurant_id?: string | null
          source?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      health_profiles: {
        Row: {
          allergies: string[] | null
          allergies_other: string | null
          assistant_persona: string | null
          created_at: string
          dietary_lifestyle: string[] | null
          dietary_restrictions: string[] | null
          eating_style: string | null
          food_preferences: string[] | null
          health_context: string | null
          health_context_skipped: boolean | null
          id: string
          primary_goal: string | null
          primary_goals: string[] | null
          taste_profile: string[] | null
          updated_at: string
          user_id: string
        }
        Insert: {
          allergies?: string[] | null
          allergies_other?: string | null
          assistant_persona?: string | null
          created_at?: string
          dietary_lifestyle?: string[] | null
          dietary_restrictions?: string[] | null
          eating_style?: string | null
          food_preferences?: string[] | null
          health_context?: string | null
          health_context_skipped?: boolean | null
          id?: string
          primary_goal?: string | null
          primary_goals?: string[] | null
          taste_profile?: string[] | null
          updated_at?: string
          user_id: string
        }
        Update: {
          allergies?: string[] | null
          allergies_other?: string | null
          assistant_persona?: string | null
          created_at?: string
          dietary_lifestyle?: string[] | null
          dietary_restrictions?: string[] | null
          eating_style?: string | null
          food_preferences?: string[] | null
          health_context?: string | null
          health_context_skipped?: boolean | null
          id?: string
          primary_goal?: string | null
          primary_goals?: string[] | null
          taste_profile?: string[] | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      restaurant_cache: {
        Row: {
          created_at: string
          fetched_at: string
          id: string
          logo_url: string | null
          menu_snapshot: Json | null
          place_id: string
          popular_dishes: Json | null
          restaurant_name: string | null
          review_quotes: Json | null
        }
        Insert: {
          created_at?: string
          fetched_at?: string
          id?: string
          logo_url?: string | null
          menu_snapshot?: Json | null
          place_id: string
          popular_dishes?: Json | null
          restaurant_name?: string | null
          review_quotes?: Json | null
        }
        Update: {
          created_at?: string
          fetched_at?: string
          id?: string
          logo_url?: string | null
          menu_snapshot?: Json | null
          place_id?: string
          popular_dishes?: Json | null
          restaurant_name?: string | null
          review_quotes?: Json | null
        }
        Relationships: []
      }
      saved_restaurants: {
        Row: {
          created_at: string
          id: string
          latitude: number | null
          logo_url: string | null
          longitude: number | null
          meal_context: Json | null
          place_id: string | null
          recommendations: Json
          restaurant_address: string | null
          restaurant_name: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          meal_context?: Json | null
          place_id?: string | null
          recommendations?: Json
          restaurant_address?: string | null
          restaurant_name: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          meal_context?: Json | null
          place_id?: string | null
          recommendations?: Json
          restaurant_address?: string | null
          restaurant_name?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
