-- Direction drafts can replace their ordered links, never delete shared inventory.
GRANT INSERT (id, route_code, label, destination, path, source),
      UPDATE (label, destination, path, source, active, verified_on)
  ON route_directions TO asasakay_admin;
GRANT INSERT (id, name, boarding_side, location, source),
      UPDATE (name, boarding_side, location, source, active, verified_on)
  ON boarding_points TO asasakay_admin;
GRANT INSERT, DELETE ON route_boarding_points TO asasakay_admin;
