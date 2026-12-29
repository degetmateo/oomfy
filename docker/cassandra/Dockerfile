FROM cr.dtsx.io/datastax/dse-server:6.9.21

RUN sed -i '/^# authentication_options:/,/^$/{s/^# //; s/enabled: false/enabled: true/}' \
  /opt/dse/resources/dse/conf/dse.yaml
