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
      admin_whitelist: {
        Row: {
          created_at: string
          email: string
          id: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
        }
        Relationships: []
      }
      application_drafts: {
        Row: {
          created_at: string
          draft_token: string | null
          id: string
          mode: string
          payload: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          draft_token?: string | null
          id?: string
          mode?: string
          payload?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          draft_token?: string | null
          id?: string
          mode?: string
          payload?: Json
          updated_at?: string
        }
        Relationships: []
      }
      applications: {
        Row: {
          application_type: string
          created_at: string
          decision_note: string | null
          declaration: boolean
          deleted_at: string | null
          deleted_by: string | null
          file_paths: Json
          flag_reasons: string[] | null
          id: string
          learner: Json
          parent1: Json
          parent2: Json | null
          reference_number: string | null
          resolve_note: string | null
          resolved_at: string | null
          resubmission_count: number
          siblings: Json
          status: Database["public"]["Enums"]["app_status"]
          submitted_at: string
          updated_at: string
          verification_checklist: Json
        }
        Insert: {
          application_type?: string
          created_at?: string
          decision_note?: string | null
          declaration?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          file_paths?: Json
          flag_reasons?: string[] | null
          id?: string
          learner: Json
          parent1: Json
          parent2?: Json | null
          reference_number?: string | null
          resolve_note?: string | null
          resolved_at?: string | null
          resubmission_count?: number
          siblings?: Json
          status?: Database["public"]["Enums"]["app_status"]
          submitted_at?: string
          updated_at?: string
          verification_checklist?: Json
        }
        Update: {
          application_type?: string
          created_at?: string
          decision_note?: string | null
          declaration?: boolean
          deleted_at?: string | null
          deleted_by?: string | null
          file_paths?: Json
          flag_reasons?: string[] | null
          id?: string
          learner?: Json
          parent1?: Json
          parent2?: Json | null
          reference_number?: string | null
          resolve_note?: string | null
          resolved_at?: string | null
          resubmission_count?: number
          siblings?: Json
          status?: Database["public"]["Enums"]["app_status"]
          submitted_at?: string
          updated_at?: string
          verification_checklist?: Json
        }
        Relationships: []
      }
      enrolled_learners: {
        Row: {
          account_no: string | null
          address: string | null
          boarding_status: string | null
          created_at: string
          current_grade: string | null
          dexterity: string | null
          dob: string | null
          doctor_contact: string | null
          doctor_name: string | null
          emergency_name: string | null
          emergency_phone: string | null
          first_name: string
          gender: string | null
          home_language: string | null
          id: string
          id_number: string
          learner_cell: string | null
          learner_email: string | null
          medical_aid: string | null
          medical_aid_number: string | null
          medical_conditions: string | null
          override_fee_block: boolean | null
          religion: string | null
          social_grant: string | null
          surname: string
          transport: string | null
          updated_at: string
        }
        Insert: {
          account_no?: string | null
          address?: string | null
          boarding_status?: string | null
          created_at?: string
          current_grade?: string | null
          dexterity?: string | null
          dob?: string | null
          doctor_contact?: string | null
          doctor_name?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          first_name: string
          gender?: string | null
          home_language?: string | null
          id?: string
          id_number: string
          learner_cell?: string | null
          learner_email?: string | null
          medical_aid?: string | null
          medical_aid_number?: string | null
          medical_conditions?: string | null
          override_fee_block?: boolean | null
          religion?: string | null
          social_grant?: string | null
          surname: string
          transport?: string | null
          updated_at?: string
        }
        Update: {
          account_no?: string | null
          address?: string | null
          boarding_status?: string | null
          created_at?: string
          current_grade?: string | null
          dexterity?: string | null
          dob?: string | null
          doctor_contact?: string | null
          doctor_name?: string | null
          emergency_name?: string | null
          emergency_phone?: string | null
          first_name?: string
          gender?: string | null
          home_language?: string | null
          id?: string
          id_number?: string
          learner_cell?: string | null
          learner_email?: string | null
          medical_aid?: string | null
          medical_aid_number?: string | null
          medical_conditions?: string | null
          override_fee_block?: boolean | null
          religion?: string | null
          social_grant?: string | null
          surname?: string
          transport?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      learner_balances: {
        Row: {
          account_no: string
          as_of_date: string
          balance: number
          class_name: string | null
          created_at: string
          enrolled_learner_id: string | null
          first_name: string
          grade: string
          id: string
          id_number: string | null
          source_file: string | null
          surname: string
          total_owing: number
          total_paid: number
          updated_at: string
        }
        Insert: {
          account_no: string
          as_of_date?: string
          balance?: number
          class_name?: string | null
          created_at?: string
          enrolled_learner_id?: string | null
          first_name: string
          grade: string
          id?: string
          id_number?: string | null
          source_file?: string | null
          surname: string
          total_owing?: number
          total_paid?: number
          updated_at?: string
        }
        Update: {
          account_no?: string
          as_of_date?: string
          balance?: number
          class_name?: string | null
          created_at?: string
          enrolled_learner_id?: string | null
          first_name?: string
          grade?: string
          id?: string
          id_number?: string | null
          source_file?: string | null
          surname?: string
          total_owing?: number
          total_paid?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learner_balances_enrolled_learner_id_fkey"
            columns: ["enrolled_learner_id"]
            isOneToOne: false
            referencedRelation: "enrolled_learners"
            referencedColumns: ["id"]
          },
        ]
      }
      registrations: {
        Row: {
          created_at: string
          docx_path: string | null
          form_data: Json
          id: string
          reference_number: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          docx_path?: string | null
          form_data: Json
          id?: string
          reference_number: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          docx_path?: string | null
          form_data?: Json
          id?: string
          reference_number?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sms_log: {
        Row: {
          application_id: string | null
          created_at: string
          error_details: string | null
          external_message_id: string | null
          id: string
          message: string
          phone_number: string
          reference_number: string | null
          sms_type: string
          status: string
          updated_at: string
        }
        Insert: {
          application_id?: string | null
          created_at?: string
          error_details?: string | null
          external_message_id?: string | null
          id?: string
          message: string
          phone_number: string
          reference_number?: string | null
          sms_type: string
          status?: string
          updated_at?: string
        }
        Update: {
          application_id?: string | null
          created_at?: string
          error_details?: string | null
          external_message_id?: string | null
          id?: string
          message?: string
          phone_number?: string
          reference_number?: string | null
          sms_type?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sms_log_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_templates: {
        Row: {
          created_at: string
          description: string | null
          id: string
          sms_type: string
          template_text: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          sms_type: string
          template_text: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          sms_type?: string
          template_text?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      attach_application_document: {
        Args: {
          _doc_key: string
          _reference_number: string
          _storage_path: string
        }
        Returns: Json
      }
      capture_fee_payment: {
        Args: { p_account_no: string; p_amount: number; p_notes?: string }
        Returns: Json
      }
      check_admin_whitelist: { Args: { _email: string }; Returns: boolean }
      check_duplicate_application: {
        Args: { _id_number: string }
        Returns: Json
      }
      delete_application_draft: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      get_application_by_id_number: {
        Args: { _id_number: string; _phone: string }
        Returns: Json
      }
      get_reference_number: { Args: { _app_id: string }; Returns: string }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_clerk: { Args: { _user_id: string }; Returns: boolean }
      load_application_draft: {
        Args: { _id: string; _token: string }
        Returns: Json
      }
      lookup_application_for_registration: {
        Args: { p_ref: string }
        Returns: Json
      }
      lookup_application_status: {
        Args: { _reference_number: string }
        Returns: Json
      }
      resubmit_application_by_reference: {
        Args: { _reference_number: string }
        Returns: Json
      }
      save_application_draft: {
        Args: {
          _id: string
          _mode: string
          _payload: Json
          _token: string
        }
        Returns: Json
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      toggle_fee_block_override: {
        Args: { p_enrolled_learner_id: string; p_override: boolean }
        Returns: undefined
      }
      update_application_submission: {
        Args: {
          _app_id: string
          _declaration: boolean
          _file_paths: Json
          _flag_reasons: string[]
          _learner: Json
          _parent1: Json
          _parent2: Json
          _siblings: Json
          _status: string
        }
        Returns: Json
      }
      verify_enrolled_learner: {
        Args: { _id_number: string; _surname: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "user" | "clerk"
      app_status: "standard" | "flagged" | "verified" | "approved" | "rejected"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions["schema"]]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions["schema"]][TableName] extends {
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions["schema"]]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions["schema"]][TableName] extends {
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions["schema"]]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions["schema"]][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  DefaultSchemaCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (DefaultSchemaCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DefaultSchema["CompositeTypes"][DefaultSchemaCompositeTypeNameOrOptions["schema"]]
    : never) = never,
> = DefaultSchemaCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? DefaultSchema["CompositeTypes"][DefaultSchemaCompositeTypeNameOrOptions["schema"]][CompositeTypeName]
  : DefaultSchemaCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][DefaultSchemaCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user", "clerk"],
      app_status: ["standard", "flagged", "verified", "approved", "rejected"],
    },
  },
} as const
