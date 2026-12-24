CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE routes (
  code text PRIMARY KEY CHECK (btrim(code) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  active boolean NOT NULL DEFAULT false,
  source text NOT NULL CHECK (btrim(source) <> ''),
  verified_on date
);

CREATE TABLE route_directions (
  id text PRIMARY KEY CHECK (btrim(id) <> ''),
  route_code text NOT NULL REFERENCES routes(code),
  label text NOT NULL CHECK (btrim(label) <> ''),
  destination text NOT NULL CHECK (btrim(destination) <> ''),
  path geometry(LineString, 4326) NOT NULL,
  active boolean NOT NULL DEFAULT false,
  source text NOT NULL CHECK (btrim(source) <> ''),
  verified_on date,
  UNIQUE (route_code, label),
  CHECK (ST_IsValid(path) AND NOT ST_IsEmpty(path) AND
         ST_CoveredBy(path, ST_MakeEnvelope(-180, -90, 180, 90, 4326)))
);

CREATE TABLE boarding_points (
  id text PRIMARY KEY CHECK (btrim(id) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  boarding_side text NOT NULL CHECK (btrim(boarding_side) <> ''),
  location geography(Point, 4326) NOT NULL CHECK (NOT ST_IsEmpty(location::geometry)),
  active boolean NOT NULL DEFAULT false,
  source text NOT NULL CHECK (btrim(source) <> ''),
  verified_on date
);

CREATE INDEX boarding_points_location_gist ON boarding_points USING gist (location);

CREATE TABLE route_boarding_points (
  direction_id text NOT NULL REFERENCES route_directions(id),
  point_id text NOT NULL REFERENCES boarding_points(id),
  sequence integer NOT NULL CHECK (sequence > 0),
  active boolean NOT NULL DEFAULT false,
  source text NOT NULL CHECK (btrim(source) <> ''),
  verified_on date,
  PRIMARY KEY (direction_id, point_id),
  UNIQUE (direction_id, sequence)
);

CREATE INDEX route_boarding_points_point_idx ON route_boarding_points (point_id);

-- Expose only reviewed combinations. A verified stop alone cannot publish a route.
CREATE VIEW published_boardings AS
SELECT r.code, r.name AS route_name, d.id AS direction_id, d.label, d.destination,
       d.path, p.id AS point_id, p.name AS point_name, p.boarding_side, p.location,
       link.sequence
FROM routes r
JOIN route_directions d ON d.route_code = r.code
JOIN route_boarding_points link ON link.direction_id = d.id
JOIN boarding_points p ON p.id = link.point_id
WHERE r.active AND d.active AND p.active AND link.active
  AND r.verified_on <= CURRENT_DATE AND d.verified_on <= CURRENT_DATE
  AND p.verified_on <= CURRENT_DATE AND link.verified_on <= CURRENT_DATE;

GRANT USAGE ON SCHEMA public TO asasakay_app;
GRANT SELECT ON published_boardings TO asasakay_app;
