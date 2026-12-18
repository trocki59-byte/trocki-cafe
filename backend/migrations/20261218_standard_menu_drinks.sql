-- Install a shared starter catalog without copying any tenant's inventory or orders.
begin;
create or replace function private.cafe2_standard_products() returns jsonb
language sql immutable set search_path='' as $$ select $menu$[
{"id":"cikolatali-pasta","name":"Çikolatalı Pasta","category":"Pastalar","price":18000,"icon":"cake","active":true},
{"id":"frambuazli-pasta","name":"Frambuazlı Pasta","category":"Pastalar","price":17000,"icon":"berry","active":true},
{"id":"san-sebastian","name":"San Sebastian","category":"Pastalar","price":19000,"icon":"cheesecake","active":true},
{"id":"limonlu-kek","name":"Limonlu Kek","category":"Kekler","price":9500,"icon":"lemon","active":true},
{"id":"havuc-kek","name":"Havuçlu Cevizli Kek","category":"Kekler","price":11000,"icon":"cake","active":true},
{"id":"brownie","name":"Brownie","category":"Kekler","price":12500,"icon":"brownie","active":true},
{"id":"tuzlu-kurabiye","name":"Tuzlu Kurabiye","category":"Kuru Pastalar","price":6500,"icon":"cookie","active":true},
{"id":"bademli-kurabiye","name":"Bademli Kurabiye","category":"Kuru Pastalar","price":7500,"icon":"cookie","active":true},
{"id":"cay","name":"Demleme Çay","category":"Çaylar","price":4000,"icon":"tea","active":true},
{"id":"ada-cayi","name":"Ada Çayı","category":"Çaylar","price":7000,"icon":"herbal","active":true},
{"id":"ihlamur","name":"Ihlamur","category":"Çaylar","price":7500,"icon":"herbal","active":true},
{"id":"yesil-cay","name":"Yeşil Çay","category":"Çaylar","price":6500,"icon":"herbal","active":true},
{"id":"turk-kahvesi","name":"Türk Kahvesi","category":"Kahveler","price":12000,"icon":"coffee","active":true},
{"id":"latte","name":"Caffè Latte","category":"Kahveler","price":14000,"icon":"latte","active":true},
{"id":"americano","name":"Americano","category":"Kahveler","price":11000,"icon":"coffee","active":true},
{"id":"cappuccino","name":"Cappuccino","category":"Kahveler","price":14000,"icon":"latte","active":true},
{"id":"pogaca-sade","name":"Sade Poğaça","category":"Poğaçalar","price":3500,"icon":"pastry","active":true},
{"id":"pogaca-peynirli","name":"Peynirli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},
{"id":"pogaca-kasarli","name":"Kaşarlı Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},
{"id":"pogaca-zeytinli","name":"Zeytinli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},
{"id":"pogaca-patatesli","name":"Patatesli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},
{"id":"pogaca-kiymali","name":"Kıymalı Poğaça","category":"Poğaçalar","price":6000,"icon":"pastry","active":true},
{"id":"pogaca-dereotlu","name":"Dereotlu Peynirli Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},
{"id":"simit","name":"Simit","category":"Simit ve Açma","price":3000,"icon":"simit","active":true},
{"id":"simit-kasarli","name":"Kaşarlı Simit","category":"Simit ve Açma","price":6000,"icon":"simit","active":true},
{"id":"acma-sade","name":"Sade Açma","category":"Simit ve Açma","price":4000,"icon":"pastry","active":true},
{"id":"acma-zeytinli","name":"Zeytinli Açma","category":"Simit ve Açma","price":5000,"icon":"pastry","active":true},
{"id":"acma-cikolatali","name":"Çikolatalı Açma","category":"Simit ve Açma","price":5500,"icon":"pastry","active":true},
{"id":"borek-kiymali","name":"Kıymalı Börek (Porsiyon)","category":"Börekler","price":14000,"icon":"borek","active":true},
{"id":"borek-patatesli","name":"Patatesli Börek (Porsiyon)","category":"Börekler","price":11000,"icon":"borek","active":true},
{"id":"borek-peynirli","name":"Peynirli Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},
{"id":"borek-ispanakli","name":"Ispanaklı Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},
{"id":"borek-su","name":"Su Böreği (Porsiyon)","category":"Börekler","price":15000,"icon":"borek","active":true},
{"id":"pizza-margherita","name":"Margherita Pizza","category":"Pizzalar","price":22000,"icon":"pizza","active":true},
{"id":"pizza-karisik","name":"Karışık Pizza","category":"Pizzalar","price":28000,"icon":"pizza","active":true},
{"id":"pizza-sucuklu","name":"Sucuklu Pizza","category":"Pizzalar","price":26000,"icon":"pizza","active":true},
{"id":"pizza-vejetaryen","name":"Vejetaryen Pizza","category":"Pizzalar","price":24000,"icon":"pizza","active":true},
{"id":"pizza-peynirli","name":"Peynirli Pizza","category":"Pizzalar","price":25000,"icon":"pizza","active":true},
{"id":"kurabiye-susamli","name":"Susamlı Tuzlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},
{"id":"kurabiye-corekotlu","name":"Çörek Otlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},
{"id":"kurabiye-mahlepli","name":"Mahlepli Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},
{"id":"kurabiye-dereotlu","name":"Dereotlu Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},
{"id":"kurabiye-cikolata-parcacikli","name":"Çikolata Parçacıklı Kurabiye","category":"Tatlı Kurabiyeler","price":7500,"icon":"cookie-new","active":true},
{"id":"kurabiye-un","name":"Un Kurabiyesi","category":"Tatlı Kurabiyeler","price":6500,"icon":"cookie-new","active":true},
{"id":"kurabiye-kakaolu","name":"Kakaolu Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},
{"id":"kurabiye-tarcinli","name":"Tarçınlı Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},
{"id":"kurabiye-hindistan-cevizli","name":"Hindistan Cevizli Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},
{"id":"kurabiye-findikli","name":"Fındıklı Kurabiye","category":"Tatlı Kurabiyeler","price":8000,"icon":"cookie-new","active":true},
{"id":"baklava-fistikli","name":"Fıstıklı Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},
{"id":"baklava-cevizli","name":"Cevizli Baklava (Porsiyon)","category":"Baklavalar","price":18000,"icon":"baklava","active":true},
{"id":"baklava-soguk","name":"Soğuk Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},
{"id":"baklava-sobiyet","name":"Şöbiyet (Porsiyon)","category":"Baklavalar","price":24000,"icon":"baklava","active":true},
{"id":"baklava-fistik-sarma","name":"Fıstık Sarma (Porsiyon)","category":"Baklavalar","price":26000,"icon":"baklava","active":true},
{"id":"baklava-havuc-dilim","name":"Havuç Dilim Baklava (Porsiyon)","category":"Baklavalar","price":25000,"icon":"baklava","active":true},
{"id":"baklava-sutlu-nuriye","name":"Sütlü Nuriye (Porsiyon)","category":"Baklavalar","price":19000,"icon":"baklava","active":true},
{"id":"espresso","name":"Espresso","category":"Kahveler","price":9000,"icon":"coffee","active":true},
{"id":"duble-espresso","name":"Duble Espresso","category":"Kahveler","price":11000,"icon":"coffee","active":true},
{"id":"ristretto","name":"Ristretto","category":"Kahveler","price":9000,"icon":"coffee","active":true},
{"id":"lungo","name":"Lungo","category":"Kahveler","price":10000,"icon":"coffee","active":true},
{"id":"filtre-kahve","name":"Filtre Kahve","category":"Kahveler","price":11000,"icon":"coffee","active":true},
{"id":"flat-white","name":"Flat White","category":"Kahveler","price":14500,"icon":"latte","active":true},
{"id":"cortado","name":"Cortado","category":"Kahveler","price":12500,"icon":"latte","active":true},
{"id":"espresso-macchiato","name":"Espresso Macchiato","category":"Kahveler","price":11000,"icon":"latte","active":true},
{"id":"latte-macchiato","name":"Latte Macchiato","category":"Kahveler","price":15000,"icon":"latte","active":true},
{"id":"mocha","name":"Mocha","category":"Kahveler","price":15500,"icon":"latte","active":true},
{"id":"beyaz-cikolatali-mocha","name":"Beyaz Çikolatalı Mocha","category":"Kahveler","price":16500,"icon":"latte","active":true},
{"id":"karamel-macchiato","name":"Karamel Macchiato","category":"Kahveler","price":16500,"icon":"latte","active":true},
{"id":"vanilyali-latte","name":"Vanilyalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},
{"id":"cikolatali-latte","name":"Çikolatalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},
{"id":"affogato","name":"Affogato","category":"Kahveler","price":16000,"icon":"coffee","active":true},
{"id":"ice-americano","name":"Ice Americano","category":"Kahveler","price":12500,"icon":"iced-coffee","active":true},
{"id":"ice-latte","name":"Ice Latte","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},
{"id":"ice-mocha","name":"Ice Mocha","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},
{"id":"cold-brew","name":"Cold Brew","category":"Kahveler","price":15000,"icon":"iced-coffee","active":true},
{"id":"frappe","name":"Frappe","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},
{"id":"dibek-kahvesi","name":"Dibek Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},
{"id":"menengic-kahvesi","name":"Menengiç Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},
{"id":"damla-sakizli-turk-kahvesi","name":"Damla Sakızlı Türk Kahvesi","category":"Kahveler","price":13500,"icon":"coffee","active":true},
{"id":"sutlu-turk-kahvesi","name":"Sütlü Türk Kahvesi","category":"Kahveler","price":13000,"icon":"coffee","active":true},
{"id":"kafeinsiz-americano","name":"Kafeinsiz Americano","category":"Kahveler","price":12000,"icon":"coffee","active":true},
{"id":"kafeinsiz-latte","name":"Kafeinsiz Latte","category":"Kahveler","price":15000,"icon":"latte","active":true},
{"id":"espresso-con-panna","name":"Espresso Con Panna","category":"Kahveler","price":11000,"icon":"coffee","active":true},
{"id":"v60-kahve","name":"V60 Demleme Kahve","category":"Kahveler","price":15000,"icon":"coffee","active":true},
{"id":"chemex-kahve","name":"Chemex Demleme Kahve","category":"Kahveler","price":16000,"icon":"coffee","active":true},
{"id":"french-press","name":"French Press Kahve","category":"Kahveler","price":13000,"icon":"coffee","active":true},
{"id":"ice-cappuccino","name":"Ice Cappuccino","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},
{"id":"ice-karamelli-latte","name":"Ice Karamelli Latte","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},
{"id":"su-330ml","name":"Şişe Su 330 ml","category":"Su ve İçecekler","price":2000,"icon":"water","active":true},
{"id":"su-500ml","name":"Şişe Su 500 ml","category":"Su ve İçecekler","price":2500,"icon":"water","active":true},
{"id":"su-1500ml","name":"Şişe Su 1,5 L","category":"Su ve İçecekler","price":5000,"icon":"water","active":true},
{"id":"maden-suyu-sade","name":"Sade Maden Suyu (Şişe)","category":"Su ve İçecekler","price":3500,"icon":"water","active":true},
{"id":"maden-suyu-limonlu","name":"Limonlu Maden Suyu (Şişe)","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},
{"id":"maden-suyu-meyveli","name":"Meyveli Maden Suyu (Şişe)","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},
{"id":"kola","name":"Kola (Kutu) 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},
{"id":"portakalli-gazoz","name":"Portakallı Gazoz (Kutu) 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},
{"id":"gazoz","name":"Sade Gazoz (Kutu) 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},
{"id":"soguk-cay","name":"Soğuk Çay 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},
{"id":"limonata","name":"Limonata","category":"Su ve İçecekler","price":7500,"icon":"drink","active":true},
{"id":"taze-portakal-suyu","name":"Taze Portakal Suyu","category":"Su ve İçecekler","price":10000,"icon":"drink","active":true},
{"id":"visne-suyu","name":"Vişne Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},
{"id":"seftali-suyu","name":"Şeftali Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},
{"id":"ayran","name":"Ayran","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},
{"id":"sicak-cikolata","name":"Sıcak Çikolata","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},
{"id":"salep","name":"Salep","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},
{"id":"sut","name":"Süt 200 ml","category":"Su ve İçecekler","price":4500,"icon":"drink","active":true},
{"id":"7up-kutu","icon":"drink","name":"7UP (Kutu)","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"cay-klasik","icon":"tea","name":"çay","price":3000,"category":"Çaylar","active":true},
{"id":"cay-bardak","icon":"tea","name":"Çay bardak","price":1500,"category":"Çaylar","active":true},
{"id":"coca-cola-kutu-250","icon":"drink","name":"Coca-Cola (Kutu) 250 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"coca-cola-zero-kutu","icon":"drink","name":"Coca-Cola Zero Sugar (Kutu)","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"enerji-icecegi-kutu-250","icon":"drink","name":"Enerji İçeceği (Kutu) 250 ml","price":7500,"category":"Su ve İçecekler","active":true},
{"id":"fanta-kutu-330","icon":"drink","name":"Fanta Portakal (Kutu) 330 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"karisik-meyve-suyu-karton-200","icon":"drink","name":"Karışık Meyve Suyu (Karton) 200 ml","price":4500,"category":"Su ve İçecekler","active":true},
{"id":"karisik-meyve-suyu-kutu-330","icon":"drink","name":"Karışık Meyve Suyu (Kutu) 330 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"kola-sekersiz-kutu-330","icon":"drink","name":"Şekersiz Kola (Kutu) 330 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"limonlu-gazoz-kutu-330","icon":"drink","name":"Limonlu Gazoz (Kutu) 330 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"lipton-limon-kutu","icon":"drink","name":"Lipton Limonlu Soğuk Çay (Kutu)","price":6000,"category":"Su ve İçecekler","active":true},
{"id":"lipton-seftali-kutu","icon":"drink","name":"Lipton Şeftalili Soğuk Çay (Kutu)","price":6000,"category":"Su ve İçecekler","active":true},
{"id":"maden-suyu-cilek-sise","icon":"drink","name":"Çilekli Maden Suyu (Şişe)","price":4000,"category":"Su ve İçecekler","active":true},
{"id":"maden-suyu-elma-sise","icon":"drink","name":"Elmalı Maden Suyu (Şişe)","price":4000,"category":"Su ve İçecekler","active":true},
{"id":"maden-suyu-karpuz-sise","icon":"drink","name":"Karpuzlu Maden Suyu (Şişe)","price":4000,"category":"Su ve İçecekler","active":true},
{"id":"maden-suyu-mandalina-sise","icon":"drink","name":"Mandalinalı Maden Suyu (Şişe)","price":4000,"category":"Su ve İçecekler","active":true},
{"id":"maden-suyu-nar-sise","icon":"drink","name":"Narlı Maden Suyu (Şişe)","price":4000,"category":"Su ve İçecekler","active":true},
{"id":"pepsi-kutu","icon":"drink","name":"Pepsi (Kutu)","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"portakal-suyu-karton-200","icon":"drink","name":"Portakal Suyu (Karton) 200 ml","price":4500,"category":"Su ve İçecekler","active":true},
{"id":"portakal-suyu-kutu-330","icon":"drink","name":"Portakal Suyu (Kutu) 330 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"red-bull-kutu","icon":"drink","name":"Red Bull (Kutu)","price":8500,"category":"Su ve İçecekler","active":true},
{"id":"schweppes-tonik-kutu","icon":"drink","name":"Schweppes Tonik (Kutu)","price":7000,"category":"Su ve İçecekler","active":true},
{"id":"seftali-suyu-karton-200","icon":"drink","name":"Şeftali Suyu (Karton) 200 ml","price":4500,"category":"Su ve İçecekler","active":true},
{"id":"soguk-cay-limon-kutu-330","icon":"drink","name":"Limonlu Soğuk Çay (Kutu) 330 ml","price":6000,"category":"Su ve İçecekler","active":true},
{"id":"soguk-cay-seftali-kutu-330","icon":"drink","name":"Şeftalili Soğuk Çay (Kutu) 330 ml","price":6000,"category":"Su ve İçecekler","active":true},
{"id":"sprite-kutu","icon":"drink","name":"Sprite (Kutu)","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"tonik-kutu-330","icon":"drink","name":"Tonik (Kutu) 330 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"uludag-gazoz-kutu","icon":"drink","name":"Uludağ Gazoz (Kutu)","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"visne-suyu-karton-200","icon":"drink","name":"Vişne Suyu (Karton) 200 ml","price":4500,"category":"Su ve İçecekler","active":true},
{"id":"visne-suyu-kutu-330","icon":"drink","name":"Vişne Suyu (Kutu) 330 ml","price":6500,"category":"Su ve İçecekler","active":true},
{"id":"yedigun-kutu","icon":"drink","name":"Yedigün (Kutu)","price":6500,"category":"Su ve İçecekler","active":true}
]$menu$::jsonb $$;
revoke all on function private.cafe2_standard_products() from public,anon,authenticated;

create or replace function public.cafe2_seed_menu(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p private.cafe2_staff; prior jsonb; extra jsonb;
begin
 p=private.cafe2_actor(p_token);
 if p.role<>'manager' then raise exception 'Standart menüyü yalnızca yönetici ekleyebilir.' using errcode='42501';end if;
 select coalesce(data->'products','[]'::jsonb) into prior from private.cafe2_state where tenant=p.tenant for update;
 p=private.cafe2_actor(p_token);
 if p.role<>'manager' then raise exception 'Standart menüyü yalnızca yönetici ekleyebilir.' using errcode='42501';end if;
 select coalesce(jsonb_agg(m.value order by m.ordinality),'[]'::jsonb) into extra
 from jsonb_array_elements(private.cafe2_standard_products()) with ordinality m
 where not exists(select 1 from jsonb_array_elements(prior) x where x->>'id'=m.value->>'id' or lower(btrim(x->>'name'))=lower(btrim(m.value->>'name')));
 update private.cafe2_state set data=jsonb_set(data,'{products}',prior||extra) where tenant=p.tenant;
 return public.cafe2_snapshot(p_token);
end $$;

create or replace function public.cafe2_setup(p_license text,p_info jsonb,p_manager text,p_staff jsonb default '[]'::jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare t uuid; m uuid; k text; item jsonb; info jsonb;
begin
 if p_license is null or p_license !~ '^[0-9a-f]{64}$' then raise exception 'Kurulum kodu geçersiz.' using errcode='22023';end if;
 info=private.cafe2_company_info(p_info);
 if char_length(btrim(coalesce(p_manager,''))) not between 2 and 80 then raise exception 'Yönetici ad soyadı gerekli.' using errcode='22023';end if;
 if jsonb_typeof(p_staff) is distinct from 'array' then raise exception 'Personel listesi geçersiz.' using errcode='22023';end if;
 if jsonb_array_length(p_staff)>50 then raise exception 'İlk kurulumda en fazla 50 personel ekleyin.' using errcode='22023';end if;
 update private.cafe2_licenses set redeemed_at=now() where digest=private.cafe2_hash(p_license) and redeemed_at is null and expires_at>now();
 if not found then raise exception 'Kurulum kodu kullanılmış veya süresi dolmuş.' using errcode='22023';end if;
 insert into private.cafe2_state(data) values(jsonb_build_object('companyName',info->>'name','companyInfo',info,'tableCount',12,'products',private.cafe2_standard_products(),'bills','[]'::jsonb)) returning tenant into t;
 insert into private.cafe2_staff(tenant,name,role) values(t,btrim(p_manager),'manager') returning id into m;
 for item in select value from jsonb_array_elements(p_staff) loop
  if coalesce(item->>'role','') not in ('cashier','waiter') or char_length(btrim(coalesce(item->>'name',''))) not between 2 and 80 then
   raise exception 'Personelin ad soyadı ve pozisyonu gerekli.' using errcode='22023';
  end if;
  insert into private.cafe2_staff(tenant,name,role) values(t,btrim(item->>'name'),item->>'role');
 end loop;
 k=private.cafe2_key();
 insert into private.cafe2_devices(digest,tenant,member) values(private.cafe2_hash(k),t,m);
 return k;
end $$;
commit;
