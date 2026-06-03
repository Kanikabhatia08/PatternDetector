async function test() {
  let binanceData = [];
  let currentEndTime = undefined;
  for (let i = 0; i < 4; i++) {
    let url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=1000`;
    if (currentEndTime) url += `&endTime=${currentEndTime}`;
    const res = await fetch(url);
    const batch = await res.json();
    binanceData = [...batch, ...binanceData];
    currentEndTime = batch[0][0] - 1;
  }
  console.log('Total:', binanceData.length);
}
test();
