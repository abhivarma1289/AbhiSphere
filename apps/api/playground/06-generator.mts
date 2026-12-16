const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function* countSlowly() {
  // TODO 1: loop i from 1 to 5
  //   await sleep(500)
  //   yield i

  for (let i = 1; i <= 5; i++) {
    await sleep(500);
    yield i;
  }
    console.log("generator finished");
}

// TODO 2: consume it with for await, printing each number as it arrives
for await (const n of countSlowly()) {
  console.log(n);
}

// TODO 3 (try it): inside your for-await loop, add `if (n === 3) break;`
//   and put a console.log("generator finished") AFTER the loop INSIDE countSlowly.
//   Does "generator finished" print? Why not?

for await (const n of countSlowly()) {
  console.log(n);
  if (n === 3) break;
}
