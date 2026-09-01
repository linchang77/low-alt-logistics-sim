# Joint UAV/UGV optimizer

This is a unified `module` package for the platform. It assigns one UAV and one UGV per order, chooses a rendezvous point, emits pickup, air and ground legs for either `uav_first` or `ugv_first`, and records custom metrics. Use it with a `rural` or `suburb` scenario that contains rendezvous points. The platform still performs final route validation; a rejected route is not silently counted as an external route. Version 1.0.1 is compatible with the SDK's frozen read-only mappings.
