# uniswapx-tool

CLI tool for UniswapX

## Installation

```sh
yarn && yarn build && npm i -g .
uniswapx -h
```

## Configuration

Create a `.env` file in the project root (see `.env.example`):

```sh
UNISWAP_API_KEY=<your api key>
UNISWAP_PRIVATE_KEY=<your private key>  # optional, can also pass --private-key at runtime
RPC_URL=<rpc url>                       # optional, only used by `approve`
```

`UNISWAP_API_KEY` is required for all `quote` and `submit` requests and is sent as the `x-api-key` header. Which key you need depends on the environment:

- `--env prod` (the default) sends requests to the production Trading API at `https://trade-api.gateway.uniswap.org`. Use an API key generated from the Uniswap developer portal at <https://developers.uniswap.org/>.
- `--env beta` sends requests to the staging Trading API at `https://beta.trade-api.gateway.uniswap.org`, which requests quotes from the beta market-maker roster. The staging Trading API does not accept developer-portal keys (requests fail with `401`). You need a staging API key, which cannot be self-served: it is issued by your Uniswap partnerships contact during quoter onboarding and is short-lived. The way beta access works may change; if your staging key stops working, check with your partnerships contact.

`UNISWAP_PRIVATE_KEY` is only needed for `submit` commands that sign the order and for `approve` — it can be omitted from `.env` and passed via `--private-key` instead.

The global `-v, --verbose` option prints request headers, request body, and response, which helps when debugging a quote or submission. The printed headers include your API key, so do not share verbose output as-is.

## Testing an RFQ quoter

Market makers use this tool as the swapper side to exercise their UniswapX RFQ quoter, usually against `--env beta` first. The canonical quoter documentation (integration, requirements, FAQ) is in the UniswapX filler and quoter section of <https://developers.uniswap.org/>; this section only covers how the tool fits in.

- **`quote` is the soft round only.** `quote` calls `POST /v1/quote`, which runs only the soft RFQ round. The hard RFQ round, which decides the exclusive filler, happens only on `submit` (`POST /v1/order`). Receiving soft-quote requests from a `quote` call does not mean your quoter won an order.
- **Fading is penalized in beta too.** Beta is not a free-fade sandbox. If your quoter wins a hard quote and does not fill the order, that is a fade, and a circuit breaker benches quoters that fade. Orders you submit yourself with this tool and let expire unfilled also count as fades, so only `submit` orders your quoter is ready to fill.
- **Promotion from beta to prod.** Your quoter must complete 5 exclusive fills in beta, each filled before the order's decay start (that is, within the exclusivity window). Send the five fill transaction hashes to your Uniswap partnerships contact as evidence.
- **Checking order status.** Orders submitted with `--env beta` are only returned by `https://beta.api.uniswap.org/v2/orders`; the production `https://api.uniswap.org/v2/orders` does not return them. Query with `?orderHash=`, `?swapper=`, `?filler=`, or `?chainId=&orderStatus=`. The `?pair=` filter is deprecated and returns an empty result.

Example beta run:

```sh
QUOTE=$(uniswapx --env beta v2 quote --tokenIn <tIn> --tokenOut <tOut> --amount <amount> --swapper <swapper>)
uniswapx --env beta v2 submit "$QUOTE"
```

### Troubleshooting

- **`401` on `--env beta`:** you are most likely using a developer-portal key. Beta needs a staging API key; see [Configuration](#configuration).
- **`No route with sufficient liquidity` on `--env beta`:** this usually means your quoter has been benched by the fade circuit breaker, not that liquidity is missing. Contact your Uniswap partnerships contact.
- **Calling the Trading API directly:** set `protocols` explicitly (for example `["UNISWAPX_V2"]`) on `POST /v1/quote`. A soft quote without an explicit protocol defaults to UniswapX V1 and reaches no quoters. The `v2` and `v3` commands set this for you.

## Approve

`submit` requires the swapper to have approved the input token to Permit2. `approve` sends that approval transaction (infinite allowance by default):

```sh
uniswapx approve --token <token> -c <chainId>
```

It signs with `--private-key` or `UNISWAP_PRIVATE_KEY` and uses `--rpc-url`, `RPC_URL`, or a public default RPC for the chain. Run `uniswapx approve -h` for all options.

## Order submission flow

UniswapX orders are submitted to the Trading API [`POST /v1/order`](https://developers.uniswap.org/docs/api-reference/post_order) endpoint. The request body is the quote response returned from `quote` plus the signed permit.

Because the full quote object must be submitted back verbatim, the `submit` commands take the JSON object printed by the matching `quote` command (not a serialized order). The typical flow is to capture the quote and pass it to submit:

```sh
QUOTE=$(uniswapx v2 quote --tokenIn <tIn> --tokenOut <tOut> --amount <amount> --swapper <swapper>)
uniswapx v2 submit "$QUOTE"
```

## UniswapX V2

### Quote

Create UniswapX V2 orders using live quotes

```sh
uniswapx v2 quote -h
Usage: uniswapx v2 quote [options]

Quote a UniswapX V2 order

Options:
  --tokenIn <tokenIn>        Token In
  --tokenOut <tokenOut>      Token Out
  --amount <amount>          Amount In Start
  --swapper <swapper>        Swapper
  --type <type>              Trade Type (choices: "exactIn", "exactOut", default: "exactIn")
  --serialize                Return serialized order (default: false)
  --cosigner [cosigner]      Cosigner
  -c, --chain-id [chainId]   chain id (default: "1")
  --openOrder                Force Open Order (default: false)
  -h, --help                 display help for command
```

```sh
uniswapx v2 quote --tokenIn <tIn> --tokenOut <tOut> --amount <amount> --swapper <swapper>

{
  chainId: 1,
  permit2Address: ...,
  reactor: ...,
  swapper: ...,
  nonce: ...,
  deadline: ...,
  additionalValidationContract: ...,
  additionalValidationData: ...,
  input: {
    token: ...,
    startAmount: ...,
    endAmount: ...
  },
  outputs: [
    {
      token: ...,
      startAmount: ...,
      endAmount: ...,
      recipient: ...
    }
  ],
  cosigner: ...,
  quoteId: ...
}
```

### Submit

Submits a UniswapX V2 order, signing it if a private key is available

Note: the private key address must:

- match the swapper address of the order
- have already approved the input token(s) to permit2

```sh
uniswapx v2 submit -h
Usage: uniswapx v2 submit [options] <quote>

Submit a UniswapX V2 order

Arguments:
  quote                        quote object JSON (as printed by `v2 quote`)

Options:
  --signature [signature]      signature
  --private-key [privateKey]   private key (overrides UNISWAP_PRIVATE_KEY env var)
  -c, --chain-id [chainId]     chain id (default: "1")
  -h, --help                   display help for command

Global Options:
  -V, --version                output the version number
  --env <env>                  Environment (choices: "beta", "prod", default: "prod")
```

### Simple order creation

Quote, sign, and submit in one command:

```sh
QUOTE=$(uniswapx v2 quote --tokenIn <tokenIn> --tokenOut <tokenOut> --amount <amountIn> --swapper <swapper>); uniswapx v2 submit "$QUOTE"
```

## UniswapX V3

### Quote

Create UniswapX V3 orders using live quotes

```sh
uniswapx v3 quote -h
Usage: uniswapx v3 quote [options]

Quote a UniswapX V3 order

Options:
  --tokenIn <tokenIn>                          Token In
  --tokenOut <tokenOut>                        Token Out
  --amount <amount>                            Amount In Start
  --swapper <swapper>                          Swapper
  --type <type>                                Trade Type (choices: "exactIn", "exactOut", default: "exactIn")
  --serialize                                  Return serialized order (default: false)
  --cosigner [cosigner]                        Cosigner
  -c, --chain-id [chainId]                     chain id (default: "42161")
  --openOrder                                  Force Open Order (default: false)
  --deadlineBufferSecs [deadlineBufferSecs]    Deadline Buffer Seconds
  --slippageTolerance [slippageTolerance]      Slippage Tolerance
  -h, --help                                   display help for command
```

```sh
uniswapx v3 quote --tokenIn <tIn> --tokenOut <tOut> --amount <amount> --swapper <swapper>

{
  chainId: 42161,
  permit2Address: ...,
  reactor: ...,
  swapper: ...,
  nonce: ...,
  deadline: ...,
  additionalValidationContract: ...,
  additionalValidationData: ...,
  cosigner: ...,
  startingBaseFee: ...,
  input: {
    token: ...,
    startAmount: ...,
    curve: ...,
    maxAmount: ...,
    adjustmentPerGweiBaseFee: ...
  },
  outputs: [
    {
      token: ...,
      startAmount: ...,
      curve: ...,
      recipient: ...,
      minAmount: ...,
      adjustmentPerGweiBaseFee: ...
    }
  ],
  quoteId: ...
}
```

### Submit

Submits a UniswapX V3 order, signing it if a private key is available

Note: the private key address must:

- match the swapper address of the order
- have already approved the input token(s) to permit2

```sh
uniswapx v3 submit -h
Usage: uniswapx v3 submit [options] <quote>

Submit a UniswapX V3 order

Arguments:
  quote                        quote object JSON (as printed by `v3 quote`)

Options:
  --signature [signature]      signature
  --private-key [privateKey]   private key (overrides UNISWAP_PRIVATE_KEY env var)
  -c, --chain-id [chainId]     chain id (default: "42161")
  -h, --help                   display help for command

Global Options:
  -V, --version                output the version number
  --env <env>                  Environment (choices: "beta", "prod", default: "prod")
```

### Simple order creation

Quote, sign, and submit in one command:

```sh
QUOTE=$(uniswapx v3 quote --tokenIn <tokenIn> --tokenOut <tokenOut> --amount <amountIn> --swapper <swapper>); uniswapx v3 submit "$QUOTE"
```

## UniswapX Priority

### Quote

Create UniswapX priority orders using live quotes

```sh
uniswapx priority quote -h
Usage: uniswapx priority quote [options]

Quote a UniswapX priority order

Options:
  --tokenIn <tokenIn>                        Token In
  --tokenOut <tokenOut>                      Token Out
  --amount <amount>                          Amount In Start
  --swapper <swapper>                        Swapper
  --type <type>                              Trade Type (choices: "exactIn", "exactOut", default: "exactIn")
  --serialize                                Return serialized order (default: false)
  --cosigner [cosigner]                      Cosigner
  -c, --chain-id [chainId]                   chain id (default: "8453")
  --slippageTolerance [slippageTolerance]    Slippage Tolerance
  -h, --help                                 display help for command
```

```sh
uniswapx priority quote --tokenIn <tIn> --tokenOut <tOut> --amount <amount> --swapper <swapper>

{
  chainId: 8453,
  permit2Address: ...,
  reactor: ...,
  swapper: ...,
  nonce: ...,
  deadline: ...,
  additionalValidationContract: ...,
  additionalValidationData: ...,
  cosigner: ...,
  auctionStartBlock: ...,
  baselinePriorityFeeWei: ...,
  input: {
    token: ...,
    amount: ...,
    mpsPerPriorityFeeWei: ...
  },
  outputs: [
    {
      token: ...,
      amount: ...,
      mpsPerPriorityFeeWei: ...,
      recipient: ...
    }
  ],
  quoteId: ...
}
```

### Submit

Submits a UniswapX priority order, signing it if a private key is available

Note: the private key address must:

- match the swapper address of the order
- have already approved the input token(s) to permit2

```sh
uniswapx priority submit -h
Usage: uniswapx priority submit [options] <quote>

Submit a UniswapX priority order

Arguments:
  quote                        quote object JSON (as printed by `priority quote`)

Options:
  --signature [signature]      signature
  --private-key [privateKey]   private key (overrides UNISWAP_PRIVATE_KEY env var)
  -c, --chain-id [chainId]     chain id (default: "1")
  -h, --help                   display help for command

Global Options:
  -V, --version                output the version number
  --env <env>                  Environment (choices: "beta", "prod", default: "prod")
```

### Simple order creation

Quote, sign, and submit in one command:

```sh
QUOTE=$(uniswapx priority quote --tokenIn <tokenIn> --tokenOut <tokenOut> --amount <amountIn> --swapper <swapper>); uniswapx priority submit "$QUOTE"
```
