
CREATE TABLE public.api_usage_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  action_type TEXT NOT NULL,
  status TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX api_usage_logs_user_action_created_idx
  ON public.api_usage_logs (user_id, action_type, created_at DESC);

CREATE INDEX api_usage_logs_user_action_status_created_idx
  ON public.api_usage_logs (user_id, action_type, status, created_at DESC);

ALTER TABLE public.api_usage_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own usage logs"
  ON public.api_usage_logs
  FOR SELECT
  USING (auth.uid() = user_id);
