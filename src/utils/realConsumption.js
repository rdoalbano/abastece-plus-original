// Método tanque cheio a tanque cheio. Não usa combustível comprado no ponto
// inicial, e não atribui consumo a uma fuel diferente ou a uma sequência incerta.
export function calculateRealConsumption(history,vehicleId) {
  if(!vehicleId||!Array.isArray(history))return [];
  const rows=history.filter(r=>String(r.vehicle?.id)===String(vehicleId))
    .sort((a,b)=>a.date.localeCompare(b.date)||String(a.createdAt).localeCompare(String(b.createdAt)));
  let start=null,last=null,liters=0,cost=0;
  const totals=new Map();
  function reset(r){start=r?.fullTank&&Number.isInteger(r.odometer)?r:null;last=start;liters=0;cost=0;}
  for(const r of rows){
    if(!Number.isInteger(r.odometer)||r.odometer<0||!Number.isFinite(r.liters)||r.liters<=0){reset(null);continue;}
    if(!start){reset(r);continue;}
    if(r.fuel!==start.fuel||r.odometer<last.odometer){reset(r);continue;}
    liters+=r.liters;cost+=r.amount;last=r;
    if(r.fullTank){
      const distance=r.odometer-start.odometer;
      if(distance>0&&liters>0){
        const t=totals.get(r.fuel)||{fuel:r.fuel,distance:0,liters:0,cost:0,intervals:0};
        t.distance+=distance;t.liters+=liters;t.cost+=cost;t.intervals++;totals.set(r.fuel,t);
      }
      reset(r);
    }
  }
  return [...totals.values()].map(row=>({...row,kmPerLiter:row.distance/row.liters,costPerKm:row.cost/row.distance}));
}
