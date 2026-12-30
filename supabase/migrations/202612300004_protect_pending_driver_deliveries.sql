-- Protect assigned deliveries in progress or awaiting re-dispatch from driver deactivation.
CREATE INDEX IF NOT EXISTS pf_orders_pending_driver_idx
  ON public.pf_orders (driver_id)
  WHERE channel = 'delivery' AND status IN ('out', 'failed') AND driver_id IS NOT NULL;

-- Serialize profile changes with dispatch/failure transitions to avoid race conditions.

CREATE OR REPLACE FUNCTION private.pf_guard_driver_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF OLD.role = 'driver'
     AND (
       (OLD.active IS TRUE AND NEW.active IS FALSE)
       OR NEW.role IS DISTINCT FROM OLD.role
     )
     AND EXISTS (
       SELECT 1
       FROM public.pf_orders o
       WHERE o.driver_id = OLD.id
         AND o.channel = 'delivery'
         AND o.status IN ('out', 'failed')
     )
  THEN
    RAISE EXCEPTION 'Não é possível desativar ou alterar o perfil do entregador enquanto houver entregas pendentes'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS pf_guard_driver_profile_update ON public.pf_profiles;
CREATE TRIGGER pf_guard_driver_profile_update
BEFORE UPDATE OF active, role ON public.pf_profiles
FOR EACH ROW
EXECUTE FUNCTION private.pf_guard_driver_profile_update();

CREATE OR REPLACE FUNCTION private.pf_guard_delivery_driver_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  driver_active boolean;
  driver_role public.pf_role;
BEGIN
  IF NEW.channel = 'delivery'
     AND NEW.status IN ('out', 'failed')
  THEN
    IF NEW.driver_id IS NULL THEN
      RAISE EXCEPTION 'A entrega pendente precisa estar atribuída a um entregador'
        USING ERRCODE = '23514';
    END IF;

    SELECT p.active, p.role
      INTO driver_active, driver_role
      FROM public.pf_profiles p
     WHERE p.id = NEW.driver_id
     FOR UPDATE;

    IF NOT FOUND OR driver_active IS DISTINCT FROM TRUE OR driver_role IS DISTINCT FROM 'driver'::public.pf_role THEN
      RAISE EXCEPTION 'A entrega exige um entregador ativo'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS pf_guard_delivery_driver_assignment ON public.pf_orders;
CREATE TRIGGER pf_guard_delivery_driver_assignment
BEFORE INSERT OR UPDATE OF channel, status, driver_id ON public.pf_orders
FOR EACH ROW
EXECUTE FUNCTION private.pf_guard_delivery_driver_assignment();
