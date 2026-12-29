[out:json][timeout:90];
rel["route"~"^(bus|minibus|share_taxi|jeepney|trolleybus|coach)$"](10.02,123.58,10.78,124.22)->.transit;
rel.transit["ref"~"^(04[BHM]|15|20[AB]|21A|21D( (odd|even))?|22[ADGI]|23D?|24G?|25|44|46|MI-0(1A|2B|3[AB]|4A))$"]->.routes;
(.transit; - .routes;);out tags;
.routes out body;
way(r.routes);out geom;
node(r.routes);out body;
