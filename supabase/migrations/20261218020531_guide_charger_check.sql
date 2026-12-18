alter table private.guide_checks
  drop constraint guide_checks_item_check,
  add constraint guide_checks_item_check check (item in (
    'water','snacks','trays','tags','papers','pens','notes','charger','audio','entry_time','follow_up','ice_prep',
    'arrival','room','seats','lighting','tray_setup','welcome','rules','intro','practice','ice',
    'first','pause','second','reflection','online','next','thanks'
  ));
